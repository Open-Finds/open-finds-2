import { BadgeCheck, BeanOff, EggOff, Fish, Leaf, MilkOff, MoonStar, NutOff, Salad, Shell, WheatOff, type LucideIcon } from 'lucide-react';

/** Dietary needs as blue outline icons, matching the category icons (founder, 14 Dec: not emoji). */
export const DIETARY_ICONS: Record<string, LucideIcon> = {
  vegetarian: Salad,
  vegan: Leaf,
  'gluten-free': WheatOff,
  halal: MoonStar,
  kosher: BadgeCheck,
  'dairy-free': MilkOff,
  'nut-allergy': NutOff,
  'egg-free': EggOff,
  'soy-allergy': BeanOff,
  'shellfish-allergy': Shell,
  pescatarian: Fish,
};
