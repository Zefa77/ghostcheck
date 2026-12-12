import { createRoot } from "react-dom/client";
import OrbitalSphereBackground from "@/components/ui/orbital-sphere";

const host = document.getElementById("orbital-sphere-root");

if (host) {
  createRoot(host).render(
    <OrbitalSphereBackground
      className="absolute inset-0"
      centered
      speed={2.1}
      scale={1.11}
      orbitOpacity={0.5}
      haloOpacity={0.32}
    />,
  );
}
