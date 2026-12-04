import Image from "next/image";
import Link from "next/link";

/**
 * Approved NahiQ logo, supplied by the user.
 * Stored at public/brand_assets/nahiq-logo.png (2172×724, transparent).
 * Used exactly as supplied — proportions and colours are not modified.
 * The wordmark includes the tagline "SKIP THE QUEUE. LIVE MORE." underneath.
 */
export function Logo({
  className = "h-11 w-auto",
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <Link
      href="/"
      className="inline-flex shrink-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      aria-label="NahiQ — home"
    >
      <Image
        src="/brand_assets/nahiq-logo.png"
        alt="NahiQ — Skip the Queue. Live More."
        width={2172}
        height={724}
        priority={priority}
        className={className}
      />
    </Link>
  );
}
