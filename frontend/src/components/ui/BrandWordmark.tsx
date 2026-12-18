interface BrandWordmarkProps {
  size?: "sm" | "lg";
}

export default function BrandWordmark({ size = "lg" }: BrandWordmarkProps) {
  const sizeClass =
    size === "lg"
      ? "text-[28px] leading-none tracking-[-1.4px]"
      : "text-[24px] leading-none tracking-[-1.4px]";

  return (
    <span
      className={`font-display inline-flex items-baseline font-extrabold select-none ${sizeClass}`}
    >
      <span className="text-sz-text-primary">sub</span>
      <span
        className="inline-block text-sz-primary"
        style={{
          transform: "skewX(-10deg)",
          transformOrigin: "bottom center",
          marginLeft: "0.015em",
          marginRight: "0.025em",
        }}
      >
        Z
      </span>
      <span className="text-sz-text-primary">ero</span>
    </span>
  );
}
