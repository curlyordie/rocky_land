import React from 'react';
import {
  Armchair, Beer, Eye, Bone, BookOpen, Coffee, Cookie, Droplet, Footprints, Hammer, Heart, HandHeart, Lightbulb, MessageCircle,
  Moon, Mountain, Music2, Palette, PawPrint, PenLine, Sailboat, Search, ShoppingBasket, Sparkles, Sprout, Utensils
} from 'lucide-react';

// One icon per thing they can be doing or needing. The bubble is only ever a read-out of the simulation (see status.js).
export const statusIcons = {
  sleep: Moon, read: BookOpen, rest: Armchair, chat: MessageCircle, draw: Palette, garden: Sprout, walkdog: PawPrint, diary: PenLine,
  row: Sailboat, make: Hammer, practice: Sparkles, music: Music2, water: Droplet, shop: ShoppingBasket, dogfood: Bone, food: Utensils,
  beer: Beer, coffee: Coffee, pet: HandHeart, treat: Cookie, walk: Footprints, think: Lightbulb, company: Heart, love: Heart,
  lookout: Mountain, sniff: Search, follow: PawPrint, watch: Eye
};

// A small, quiet bubble with an icon. A need gets a warm tint and a slow pulse; an activity just floats.
export function StatusBubble({ status, who }) {
  if (!status) return null;
  const Icon = statusIcons[status.icon] ?? Lightbulb;
  return <span className={`status-bubble ${status.kind} ${who} i-${status.icon}`} role="img" aria-label={`${who === 'rocky' ? 'Rocky' : 'Ricky'}: ${status.label}`} title={status.label}>
    <Icon size={15} strokeWidth={2.2}/>
  </span>;
}
