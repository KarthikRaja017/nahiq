"""Phase 1 customisation engine — groups/options/conditions/templates.

Customer-facing: GET /menu-items/{id}/customisations returns ONLY that
product's groups (required first, conditions attached). Restaurant
staff manage groups/options/templates; attaching a template COPIES the
groups/options, so later edits to either side are independent.
"""
import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_restaurant_access
from app.models import (CustomizationCondition, CustomizationGroup,
                        CustomizationOption, CustomizationTemplate, MenuItem,
                        ProductCustomizationGroup, TemplateGroup,
                        TemplateOption)
from app.schemas import (CustomizationGroupIn, CustomizationGroupUpdate,
                         CustomizationOptionIn, CustomizationOptionUpdate,
                         CustomizationTemplateIn, ProductGroupAttachIn,
                         TemplateAttachIn)
from app.services import customisation as engine

router = APIRouter(tags=["customisations"])


def _option_out(o: CustomizationOption) -> dict:
    return {"id": o.id, "group_id": o.group_id, "name": o.name,
            "extra_price_paise": o.extra_price_paise, "is_available": o.is_available,
            "is_default": o.is_default, "display_order": o.display_order,
            "image_url": o.image_url}


def _group_full(db: Session, g: CustomizationGroup) -> dict:
    d = engine._group_out(db, g)
    d["restaurant_id"] = g.restaurant_id
    return d


def _item_or_404(db, mid):
    item = db.get(MenuItem, mid)
    if not item or item.deleted_at:
        raise HTTPException(status_code=404, detail="Menu item not found")
    return item


# ---------- Customer-facing: this product's groups only ----------
@router.get("/menu-items/{mid}/customisations")
def product_customisations(mid: int, db: Session = Depends(get_db)):
    _item_or_404(db, mid)
    return engine.groups_for_product(db, mid)


# ---------- Restaurant-scoped CRUD ----------
@router.get("/restaurants/{rid}/customization-groups")
def list_groups(rid: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    groups = (db.query(CustomizationGroup).filter_by(restaurant_id=rid)
              .order_by(CustomizationGroup.display_order).all())
    return [_group_full(db, g) for g in groups]


@router.post("/restaurants/{rid}/customization-groups", status_code=201)
def create_group(rid: int, data: CustomizationGroupIn,
                 user=Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    g = CustomizationGroup(restaurant_id=rid, name=data.name, description=data.description,
                           selection_type=data.selection_type, required=data.required,
                           min_selections=data.min_selections, max_selections=data.max_selections,
                           display_order=data.display_order)
    db.add(g)
    db.flush()
    for i, opt in enumerate(data.options):
        payload = opt.model_dump()
        # Preserve authoring order: list position is the display order
        # unless the caller set one explicitly.
        if not payload.get("display_order"):
            payload["display_order"] = i
        db.add(CustomizationOption(group_id=g.id, **payload))
    for cond in data.conditions:
        if not cond.depends_on_option_id and not cond.depends_on_group_id:
            raise HTTPException(status_code=400,
                                detail="A condition needs depends_on_option_id or depends_on_group_id")
        db.add(CustomizationCondition(group_id=g.id, **cond.model_dump()))
    db.commit()
    db.refresh(g)
    return _group_full(db, g)


@router.patch("/customization-groups/{gid}")
def update_group(gid: str, data: CustomizationGroupUpdate,
                 user=Depends(get_current_user), db: Session = Depends(get_db)):
    g = db.get(CustomizationGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Customisation group not found")
    require_restaurant_access(g.restaurant_id, user, db)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(g, k, v)
    db.commit()
    db.refresh(g)
    return _group_full(db, g)


@router.delete("/customization-groups/{gid}")
def delete_group(gid: str, user=Depends(get_current_user), db: Session = Depends(get_db)):
    g = db.get(CustomizationGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Customisation group not found")
    require_restaurant_access(g.restaurant_id, user, db)
    db.delete(g)
    db.commit()
    return {"deleted": True, "id": gid}


@router.post("/customization-groups/{gid}/options", status_code=201)
def add_option(gid: str, data: CustomizationOptionIn,
               user=Depends(get_current_user), db: Session = Depends(get_db)):
    g = db.get(CustomizationGroup, gid)
    if not g:
        raise HTTPException(status_code=404, detail="Customisation group not found")
    require_restaurant_access(g.restaurant_id, user, db)
    o = CustomizationOption(group_id=g.id, **data.model_dump())
    db.add(o)
    db.commit()
    db.refresh(o)
    return _option_out(o)


@router.patch("/customization-options/{oid}")
def update_option(oid: str, data: CustomizationOptionUpdate,
                  user=Depends(get_current_user), db: Session = Depends(get_db)):
    o = db.get(CustomizationOption, oid)
    if not o:
        raise HTTPException(status_code=404, detail="Customisation option not found")
    g = db.get(CustomizationGroup, o.group_id)
    require_restaurant_access(g.restaurant_id, user, db)
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(o, k, v)
    db.commit()
    db.refresh(o)
    return _option_out(o)


@router.delete("/customization-options/{oid}")
def delete_option(oid: str, user=Depends(get_current_user), db: Session = Depends(get_db)):
    o = db.get(CustomizationOption, oid)
    if not o:
        raise HTTPException(status_code=404, detail="Customisation option not found")
    g = db.get(CustomizationGroup, o.group_id)
    require_restaurant_access(g.restaurant_id, user, db)
    db.delete(o)
    db.commit()
    return {"deleted": True, "id": oid}


# ---------- Attach groups / templates to products (copy-on-attach) ----------
@router.post("/menu-items/{mid}/customization-groups", status_code=201)
def attach_group(mid: int, data: ProductGroupAttachIn,
                 user=Depends(get_current_user), db: Session = Depends(get_db)):
    item = _item_or_404(db, mid)
    require_restaurant_access(item.restaurant_id, user, db)
    g = db.get(CustomizationGroup, data.group_id)
    if not g or g.restaurant_id != item.restaurant_id:
        raise HTTPException(status_code=404, detail="Customisation group not found for this restaurant")
    existing = (db.query(ProductCustomizationGroup)
                .filter_by(menu_item_id=mid, group_id=g.id).first())
    if existing:
        raise HTTPException(status_code=400, detail="Group already attached to this product")
    link = ProductCustomizationGroup(menu_item_id=mid, group_id=g.id,
                                     display_order=data.display_order,
                                     overrides=json.dumps(data.overrides) if data.overrides else None)
    db.add(link)
    db.commit()
    return {"attached": True, "menu_item_id": mid, "group_id": g.id}


@router.delete("/menu-items/{mid}/customization-groups/{gid}")
def detach_group(mid: int, gid: str, user=Depends(get_current_user),
                 db: Session = Depends(get_db)):
    item = _item_or_404(db, mid)
    require_restaurant_access(item.restaurant_id, user, db)
    link = (db.query(ProductCustomizationGroup)
            .filter_by(menu_item_id=mid, group_id=gid).first())
    if not link:
        raise HTTPException(status_code=404, detail="Group not attached to this product")
    db.delete(link)
    db.commit()
    return {"detached": True, "menu_item_id": mid, "group_id": gid}


@router.get("/restaurants/{rid}/customization-templates")
def list_templates(rid: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    out = []
    for t in db.query(CustomizationTemplate).filter_by(restaurant_id=rid).all():
        gids = [row.group_id for row in
                db.query(TemplateGroup).filter_by(template_id=t.id).all()]
        out.append({"id": t.id, "restaurant_id": t.restaurant_id, "name": t.name,
                    "is_shared": t.is_shared, "group_ids": gids})
    return out


@router.post("/restaurants/{rid}/customization-templates", status_code=201)
def create_template(rid: int, data: CustomizationTemplateIn,
                    user=Depends(get_current_user), db: Session = Depends(get_db)):
    require_restaurant_access(rid, user, db)
    t = CustomizationTemplate(restaurant_id=rid, name=data.name, is_shared=data.is_shared)
    db.add(t)
    db.flush()
    for i, gid in enumerate(data.group_ids):
        g = db.get(CustomizationGroup, gid)
        if not g or g.restaurant_id != rid:
            raise HTTPException(status_code=400, detail=f"Group {gid} not found for this restaurant")
        db.add(TemplateGroup(template_id=t.id, group_id=gid, display_order=i))
        for o in db.query(CustomizationOption).filter_by(group_id=gid).all():
            db.add(TemplateOption(template_id=t.id, option_id=o.id))
    db.commit()
    db.refresh(t)
    return {"id": t.id, "restaurant_id": rid, "name": t.name,
            "is_shared": t.is_shared, "group_ids": data.group_ids}


@router.post("/restaurants/{rid}/customization-templates/attach", status_code=201)
def attach_template(rid: int, data: TemplateAttachIn,
                    user=Depends(get_current_user), db: Session = Depends(get_db)):
    """Copy-on-attach: each template group is COPIED (new group + options)
    and attached to every listed product, so later edits to the template
    or to one product's copy never affect the others."""
    require_restaurant_access(rid, user, db)
    t = db.get(CustomizationTemplate, data.template_id)
    if not t or t.restaurant_id != rid:
        raise HTTPException(status_code=404, detail="Template not found")
    template_groups = (db.query(TemplateGroup).filter_by(template_id=t.id)
                       .order_by(TemplateGroup.display_order).all())
    if not template_groups:
        raise HTTPException(status_code=400, detail="Template has no groups")
    attached = []
    for mid in data.menu_item_ids:
        item = _item_or_404(db, mid)
        if item.restaurant_id != rid:
            raise HTTPException(status_code=400, detail=f"Menu item {mid} belongs to another restaurant")
        # Pass 1 — copy every group + its options, recording id maps.
        group_map: dict[str, str] = {}
        option_map: dict[str, str] = {}
        copies: list[tuple[CustomizationGroup, CustomizationGroup, int]] = []
        for tg in template_groups:
            src = db.get(CustomizationGroup, tg.group_id)
            if not src:
                continue
            copy = CustomizationGroup(
                restaurant_id=rid, name=src.name, description=src.description,
                selection_type=src.selection_type, required=src.required,
                min_selections=src.min_selections, max_selections=src.max_selections,
                display_order=src.display_order)
            db.add(copy)
            db.flush()
            group_map[src.id] = copy.id
            for o in db.query(CustomizationOption).filter_by(group_id=src.id).all():
                new_o = CustomizationOption(group_id=copy.id, name=o.name,
                                            extra_price_paise=o.extra_price_paise,
                                            is_available=o.is_available, is_default=o.is_default,
                                            display_order=o.display_order, image_url=o.image_url)
                db.add(new_o)
                db.flush()
                option_map[o.id] = new_o.id
            copies.append((src, copy, tg.display_order))
        # Pass 2 — copy conditions with ids remapped to the copies, so a
        # copied conditional group still depends on the copied options.
        for src, copy, _order in copies:
            for c in db.query(CustomizationCondition).filter_by(group_id=src.id).all():
                db.add(CustomizationCondition(
                    group_id=copy.id,
                    depends_on_option_id=option_map.get(c.depends_on_option_id or "")
                    if c.depends_on_option_id else None,
                    depends_on_group_id=group_map.get(c.depends_on_group_id or "")
                    if c.depends_on_group_id else None,
                    operator=c.operator))
            existing = (db.query(ProductCustomizationGroup)
                        .filter_by(menu_item_id=mid, group_id=copy.id).first())
            if not existing:
                db.add(ProductCustomizationGroup(menu_item_id=mid, group_id=copy.id,
                                                 display_order=_order))
                attached.append({"menu_item_id": mid, "group_id": copy.id})
    db.commit()
    return {"attached": attached, "template_id": t.id}
