import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
}

export function BrandLogo({ size = "md" }: BrandLogoProps) {
  const iconDimensions = size === "sm" ? "h-8 w-8 rounded-lg" : "h-9 w-9 rounded-xl";
  const textSize = size === "sm" ? "text-base" : "text-lg";

  return (
    <Link
      href="/"
      className="inline-flex items-center gap-2.5 font-bold tracking-tight text-foreground transition-opacity hover:opacity-90"
    >
      <span
        className={`${iconDimensions} inline-flex items-center justify-center bg-gradient-to-br from-[#FF7A45] to-[#FF5A36] text-white shadow-sm shadow-orange-500/25`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
        >
          <path d="M12 3c2.5 2.6 4 5.2 4 8a4 4 0 1 1-8 0c0-2.8 1.5-5.4 4-8Z" />
          <path d="M6 17h12" />
          <path d="M8 20h8" />
        </svg>
      </span>
      <span className={`${textSize} leading-none`}>
        Twiggy <span className="text-accent">Genie</span>
      </span>
    </Link>
  );
}
