import { Car, Home, Smartphone, Laptop, Sofa, Shirt, Baby, Wrench, Hammer, Building2, Dumbbell, Ticket, PawPrint, Briefcase, Gem, Tag, type LucideIcon } from "lucide-react";
import type { DepartmentKey } from "@/lib/departments";

const ICONS: Record<DepartmentKey, LucideIcon> = {
  vehicles: Car,
  property: Home,
  phones: Smartphone,
  electronics: Laptop,
  home: Sofa,
  fashion: Shirt,
  kids: Baby,
  services: Wrench,
  repair: Hammer,
  business: Building2,
  leisure: Dumbbell,
  tickets: Ticket,
  animals: PawPrint,
  jobs: Briefcase,
  collectibles: Gem,
  other: Tag,
};

export function DepartmentIcon({ department, className }: { department: DepartmentKey; className?: string }) {
  const Icon = ICONS[department];
  return <Icon className={className} aria-hidden />;
}
