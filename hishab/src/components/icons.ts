import {
  Wallet, Landmark, Smartphone, CreditCard, LineChart, PiggyBank, HandCoins, CircleEllipsis,
  ShoppingBasket, UtensilsCrossed, Home, Zap, Flame, Droplets, Wifi, Car, HeartPulse, GraduationCap,
  ShoppingBag, Users, Sparkles, Moon, HandHeart, Clapperboard, Scissors, Plane, Repeat, Receipt, Gift,
  Briefcase, BadgePlus, Store, Laptop, Building2, Percent, TrendingUp, Undo2, ArrowLeftRight, Inbox, Tag,
  Coffee, Shirt, Baby, PawPrint, Dumbbell, Fuel, Bus, BookOpen, Wrench, Pill, Music, Gamepad2, Phone, Tv, Bike,
  Fish, Apple, Cake, Hotel, Ticket, Shield, Heart, Star,
  type LucideIcon,
} from 'lucide-react';

const MAP: Record<string, LucideIcon> = {
  Wallet, Landmark, Smartphone, CreditCard, LineChart, PiggyBank, HandCoins, CircleEllipsis,
  ShoppingBasket, UtensilsCrossed, Home, Zap, Flame, Droplets, Wifi, Car, HeartPulse, GraduationCap,
  ShoppingBag, Users, Sparkles, Moon, HandHeart, Clapperboard, Scissors, Plane, Repeat, Receipt, Gift,
  Briefcase, BadgePlus, Store, Laptop, Building2, Percent, TrendingUp, Undo2, ArrowLeftRight, Inbox, Tag,
  Coffee, Shirt, Baby, PawPrint, Dumbbell, Fuel, Bus, BookOpen, Wrench, Pill, Music, Gamepad2, Phone, Tv, Bike,
  Fish, Apple, Cake, Hotel, Ticket, Shield, Heart, Star,
};

/** Icons offered for categories (names as stored in the sheet). */
export const CATEGORY_ICONS = [
  'Tag', 'ShoppingBasket', 'UtensilsCrossed', 'Coffee', 'Fish', 'Apple', 'Cake', 'Home', 'Zap', 'Flame', 'Droplets', 'Wifi', 'Phone', 'Tv',
  'Car', 'Bus', 'Bike', 'Fuel', 'Plane', 'Hotel', 'Ticket', 'HeartPulse', 'Pill', 'Dumbbell', 'GraduationCap', 'BookOpen', 'Baby', 'PawPrint',
  'ShoppingBag', 'Shirt', 'Scissors', 'Sparkles', 'Gift', 'HandHeart', 'Moon', 'Users', 'Heart', 'Clapperboard', 'Music', 'Gamepad2',
  'Wrench', 'Shield', 'Receipt', 'Repeat', 'Briefcase', 'Laptop', 'Store', 'Building2', 'Percent', 'TrendingUp', 'BadgePlus', 'Star', 'CircleEllipsis',
];

export const iconFor = (name: string): LucideIcon => MAP[name] ?? Tag;

export const ACCOUNT_KINDS = [
  { value: 'cash', label: 'Cash', icon: 'Wallet', color: '#10b981' },
  { value: 'bank', label: 'Bank account', icon: 'Landmark', color: '#3b82f6' },
  { value: 'mobile', label: 'Mobile wallet', icon: 'Smartphone', color: '#e2136e' },
  { value: 'card', label: 'Credit card', icon: 'CreditCard', color: '#f59e0b' },
  { value: 'bo', label: 'BO / Brokerage', icon: 'LineChart', color: '#8b5cf6' },
  { value: 'savings', label: 'Savings / FDR / DPS', icon: 'PiggyBank', color: '#0d9488' },
  { value: 'loan', label: 'Loan', icon: 'HandCoins', color: '#ef4444' },
  { value: 'other', label: 'Other', icon: 'CircleEllipsis', color: '#64748b' },
] as const;

export const PROVIDERS: Record<string, string[]> = {
  mobile: ['bKash', 'Nagad', 'Rocket', 'Upay', 'Tap', 'Other'],
  bank: ['BRAC Bank', 'Dutch-Bangla Bank', 'City Bank', 'Eastern Bank', 'Islami Bank', 'Sonali Bank', 'Prime Bank', 'Standard Chartered', 'Mutual Trust Bank', 'Other'],
};

export const COLORS = ['#10b981', '#0d9488', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#d946ef', '#e2136e', '#f43f5e', '#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#64748b'];
