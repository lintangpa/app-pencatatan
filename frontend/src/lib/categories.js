// Ikon & warna untuk kategori, dompet, dsb. Disimpan di DB sebagai kunci (mis. "utensils", "orange").
import {
  Utensils, Coffee, Bike, Car, Bus, Fuel, ShoppingBasket, ShoppingBag, Receipt, Wifi, Smartphone, HeartPulse, Pill,
  Clapperboard, Gamepad2, Music, GraduationCap, BookOpen, House, Zap, Droplet, PiggyBank, HandHeart, Shirt, Gift, Baby,
  PawPrint, Dumbbell, CreditCard, Plane, Wallet, Banknote, Landmark, Briefcase, CirclePlus, TrendingUp, Tag, Ellipsis,
  Sparkles, Scissors, Wrench, Users,
} from "lucide-react";

export const ICONS = {
  utensils: Utensils, coffee: Coffee, bike: Bike, car: Car, bus: Bus, fuel: Fuel,
  "shopping-basket": ShoppingBasket, "shopping-bag": ShoppingBag, receipt: Receipt, wifi: Wifi, smartphone: Smartphone,
  "heart-pulse": HeartPulse, pill: Pill, clapperboard: Clapperboard, "gamepad-2": Gamepad2, music: Music,
  "graduation-cap": GraduationCap, "book-open": BookOpen, house: House, zap: Zap, droplet: Droplet,
  "piggy-bank": PiggyBank, "hand-heart": HandHeart, shirt: Shirt, gift: Gift, baby: Baby, "paw-print": PawPrint,
  dumbbell: Dumbbell, "credit-card": CreditCard, plane: Plane, wallet: Wallet, banknote: Banknote, landmark: Landmark,
  briefcase: Briefcase, "circle-plus": CirclePlus, "trending-up": TrendingUp, tag: Tag, ellipsis: Ellipsis,
  sparkles: Sparkles, scissors: Scissors, wrench: Wrench, users: Users,
};
export const ICON_KEYS = Object.keys(ICONS);

// Kelas Tailwind ditulis lengkap supaya ikut ter-generate
export const COLORS = {
  green: { soft: "bg-emerald-500/15", text: "text-emerald-600 dark:text-emerald-400", solid: "bg-emerald-500", hex: "#10b981" },
  teal: { soft: "bg-teal-500/15", text: "text-teal-600 dark:text-teal-400", solid: "bg-teal-500", hex: "#14b8a6" },
  blue: { soft: "bg-sky-500/15", text: "text-sky-600 dark:text-sky-400", solid: "bg-sky-500", hex: "#0ea5e9" },
  indigo: { soft: "bg-indigo-500/15", text: "text-indigo-600 dark:text-indigo-400", solid: "bg-indigo-500", hex: "#6366f1" },
  purple: { soft: "bg-violet-500/15", text: "text-violet-600 dark:text-violet-400", solid: "bg-violet-500", hex: "#8b5cf6" },
  pink: { soft: "bg-pink-500/15", text: "text-pink-600 dark:text-pink-400", solid: "bg-pink-500", hex: "#ec4899" },
  red: { soft: "bg-rose-500/15", text: "text-rose-600 dark:text-rose-400", solid: "bg-rose-500", hex: "#f43f5e" },
  orange: { soft: "bg-orange-500/15", text: "text-orange-600 dark:text-orange-400", solid: "bg-orange-500", hex: "#f97316" },
  amber: { soft: "bg-amber-500/15", text: "text-amber-600 dark:text-amber-400", solid: "bg-amber-500", hex: "#f59e0b" },
  slate: { soft: "bg-slate-500/15", text: "text-slate-600 dark:text-slate-300", solid: "bg-slate-500", hex: "#64748b" },
};
export const COLOR_KEYS = Object.keys(COLORS);

export const iconOf = (key) => ICONS[key] || Tag;
export const colorOf = (key) => COLORS[key] || COLORS.slate;
