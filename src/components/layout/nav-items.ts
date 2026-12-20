import {
  LayoutDashboard,
  FileText,
  Users,
  Package,
  Settings,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom bar (max 4). */
  mobile: boolean;
};

export const navItems: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, mobile: true },
  { href: "/invoices", label: "Invoices", icon: FileText, mobile: true },
  { href: "/customers", label: "Customers", icon: Users, mobile: true },
  { href: "/items", label: "Items", icon: Package, mobile: false },
  { href: "/settings/business", label: "Settings", icon: Settings, mobile: true },
];

export function isActive(pathname: string, href: string): boolean {
  if (href.startsWith("/settings")) return pathname.startsWith("/settings");
  return pathname === href || pathname.startsWith(`${href}/`);
}
