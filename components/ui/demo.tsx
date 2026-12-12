import OrbitalSphereBackground from "@/components/ui/orbital-sphere";

export default function OrbitalSphereDemo() {
  return (
    <div className="relative h-[600px] w-full overflow-hidden rounded-xl bg-background">
      <OrbitalSphereBackground className="absolute inset-0" />
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <span className="text-xs uppercase tracking-[0.2em] text-muted-foreground">
          Three.js · Structure Flow
        </span>
        <h2 className="max-w-md text-3xl font-semibold text-foreground">
          Orbital Sphere
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          An amber particle sphere with orbital rings and
          luminous data nodes.
        </p>
      </div>
    </div>
  );
}
