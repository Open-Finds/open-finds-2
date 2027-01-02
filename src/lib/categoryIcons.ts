import { Coffee, Compass, IceCream, Mountain, Music2, Utensils, Wine, type LucideIcon } from 'lucide-react';
import type { Category } from './taxonomy';

/** The planner's category icons, drawn in info blue (founder, 4 and 6 Dec: these, not emoji). */
export const CATEGORY_ICONS: Record<Category, LucideIcon> = {
  food: Utensils, dessert: IceCream, cafe: Coffee, bar: Wine, activity: Compass, nightlife: Music2, outdoors: Mountain,
};
