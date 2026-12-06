"""Phase 1 customisation engine — groups/options/conditions resolved
server-side, order-time validation + pricing, and snapshot rows.

Client payload shape for one menu item (``customisations`` dict):
  {"groups": {"<group_id>": ["<option_id>", ...] | "<text answer>" | "<option_id>"}}
Legacy variant/add-on payloads are handled separately by
order_service.price_customisations; this engine only prices the new
group selections, and both deltas are summed at order time.
"""
import json

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import (CustomizationCondition, CustomizationGroup,
                        CustomizationOption, OrderItemCustomization,
                        ProductCustomizationGroup)


def _group_out(db: Session, group: CustomizationGroup, display_order: int = 0) -> dict:
    options = (db.query(CustomizationOption)
               .filter_by(group_id=group.id)
               .order_by(CustomizationOption.display_order, CustomizationOption.id).all())
    conditions = db.query(CustomizationCondition).filter_by(group_id=group.id).all()
    return {
        "id": group.id,
        "name": group.name,
        "description": group.description,
        "selection_type": group.selection_type,
        "required": group.required,
        "min_selections": group.min_selections,
        "max_selections": group.max_selections,
        "display_order": display_order,
        "is_active": group.is_active,
        "options": [{"id": o.id, "name": o.name, "extra_price_paise": o.extra_price_paise,
                     "is_available": o.is_available, "is_default": o.is_default,
                     "image_url": o.image_url} for o in options],
        "conditions": [{"depends_on_option_id": c.depends_on_option_id,
                        "depends_on_group_id": c.depends_on_group_id,
                        "operator": c.operator} for c in conditions],
    }


def groups_for_product(db: Session, menu_item_id: int) -> list[dict]:
    """ONLY this product's groups, required first, then display order.
    Conditional groups are returned with their conditions; the client
    hides a group until its condition is satisfied, and the server
    re-checks conditions at order time."""
    links = (db.query(ProductCustomizationGroup)
             .filter_by(menu_item_id=menu_item_id)
             .order_by(ProductCustomizationGroup.display_order).all())
    out = []
    for link in links:
        group = db.get(CustomizationGroup, link.group_id)
        if not group or not group.is_active:
            continue
        overrides = {}
        if link.overrides:
            try:
                overrides = json.loads(link.overrides)
            except ValueError:
                overrides = {}
        d = _group_out(db, group, link.display_order)
        if overrides.get("required") is not None:
            d["required"] = bool(overrides["required"])
        if overrides.get("min_selections") is not None:
            d["min_selections"] = int(overrides["min_selections"])
        if overrides.get("max_selections") is not None:
            d["max_selections"] = int(overrides["max_selections"])
        out.append(d)
    out.sort(key=lambda g: (not g["required"], g["display_order"]))
    return out


def _conditions_satisfied(group: dict, selections: dict) -> bool:
    """A group with conditions is only applicable when ALL its
    conditions hold against the customer's other selections.
    A condition may name only an option (no group): then the option is
    searched across ALL selected groups, since the option's group is
    implied by the option itself."""
    for cond in group.get("conditions") or []:
        dep_group = cond.get("depends_on_group_id")
        dep_option = cond.get("depends_on_option_id")
        if dep_group:
            chosen = selections.get(dep_group)
            chosen_ids = set()
            if isinstance(chosen, list):
                chosen_ids = {str(x) for x in chosen}
            elif chosen is not None:
                chosen_ids = {str(chosen)}
        else:
            chosen_ids = set()
            for value in selections.values():
                if isinstance(value, list):
                    chosen_ids.update(str(x) for x in value)
                elif value is not None:
                    chosen_ids.add(str(value))
        selected = dep_option is None or str(dep_option) in chosen_ids
        if cond.get("operator") == "not_selected":
            selected = not selected
        if not selected:
            return False
    return True


def validate_and_price(db: Session, menu_item_id: int, item_name: str,
                       customisations) -> tuple[int, list[dict]]:
    """Validate the customer's group selections for one menu item and
    return (extra_price_paise, snapshot_rows). Raises 400 on any
    violation: unknown group/option, unavailable option, required group
    missing, min/max counts, unsatisfied condition, text answer missing
    for a required text group."""
    if not customisations:
        groups = groups_for_product(db, menu_item_id)
        missing = [g["name"] for g in groups
                   if g["required"] and _conditions_satisfied(g, {})]
        if missing:
            raise HTTPException(status_code=400,
                                detail=f"Required customisation missing: {', '.join(missing)}")
        return 0, []
    if isinstance(customisations, str):
        try:
            customisations = json.loads(customisations)
        except ValueError:
            raise HTTPException(status_code=400, detail="customisations must be a JSON object")
    if not isinstance(customisations, dict):
        raise HTTPException(status_code=400, detail="customisations must be a JSON object")
    selections = customisations.get("groups") or {}
    if not isinstance(selections, dict):
        raise HTTPException(status_code=400, detail="customisations.groups must be an object")
    groups = groups_for_product(db, menu_item_id)
    by_id = {g["id"]: g for g in groups}
    unknown = [gid for gid in selections if gid not in by_id]
    if unknown:
        raise HTTPException(status_code=400,
                            detail=f"Customisation group {unknown[0]} is not available for {item_name}")
    total = 0
    snapshots: list[dict] = []
    for group in groups:
        applicable = _conditions_satisfied(group, selections)
        raw = selections.get(group["id"])
        if not applicable:
            if raw not in (None, [], ""):
                raise HTTPException(
                    status_code=400,
                    detail=f"Customisation '{group['name']}' does not apply to the selected options")
            continue
        if group["selection_type"] == "text":
            answer = (raw or "").strip() if isinstance(raw, str) else ""
            if group["required"] and not answer:
                raise HTTPException(status_code=400,
                                    detail=f"Required customisation missing: {group['name']}")
            if answer:
                snapshots.append({"group_name": group["name"], "option_name": answer,
                                  "extra_price_paise": 0, "quantity": 1})
            continue
        chosen = raw if isinstance(raw, list) else ([raw] if raw else [])
        if group["selection_type"] == "single" and len(chosen) > 1:
            raise HTTPException(status_code=400,
                                detail=f"Customisation '{group['name']}' allows only one selection")
        if group["required"] and not chosen:
            raise HTTPException(status_code=400,
                                detail=f"Required customisation missing: {group['name']}")
        if len(chosen) < (group["min_selections"] or 0):
            raise HTTPException(status_code=400,
                                detail=f"Customisation '{group['name']}' needs at least {group['min_selections']} selection(s)")
        if group["max_selections"] is not None and len(chosen) > group["max_selections"]:
            raise HTTPException(status_code=400,
                                detail=f"Customisation '{group['name']}' allows at most {group['max_selections']} selection(s)")
        options_by_id = {o["id"]: o for o in group["options"]}
        for oid in chosen:
            opt = options_by_id.get(str(oid))
            if not opt:
                raise HTTPException(status_code=400,
                                    detail=f"Option {oid} is not available for '{group['name']}'")
            if not opt["is_available"]:
                raise HTTPException(status_code=400,
                                    detail=f"Option '{opt['name']}' is unavailable")
            total += opt["extra_price_paise"] or 0
            snapshots.append({"group_name": group["name"], "option_name": opt["name"],
                              "extra_price_paise": opt["extra_price_paise"] or 0,
                              "quantity": 1})
    return total, snapshots


def save_snapshots(db: Session, order_item_id: int, snapshots: list[dict], quantity: int) -> None:
    for s in snapshots:
        db.add(OrderItemCustomization(order_item_id=order_item_id,
                                      group_name=s["group_name"],
                                      option_name=s.get("option_name"),
                                      extra_price_paise=s.get("extra_price_paise") or 0,
                                      quantity=quantity))
