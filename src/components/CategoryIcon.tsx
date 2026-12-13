import {
  ArrowLeftRight, Baby, BadgePercent, Banknote, Bike, BookOpen, Briefcase, Building2, Car, Clapperboard, Coffee,
  Dices, Dumbbell, Ellipsis, Fuel, Gamepad2, Gift, GraduationCap, HandCoins, Heart, HeartPulse, House, Key,
  Landmark, Laptop, Lightbulb, Music, Package, PawPrint, PiggyBank, Plane, ReceiptText, Repeat, Scissors, Shirt,
  ShoppingBag, ShoppingBasket, Smartphone, Sparkles, TrendingUp, Trophy, Undo2, Users, Utensils, Wine, Wrench,
  type LucideIcon,
} from 'lucide-react'

export const ICONS: Record<string, LucideIcon> = {
  food: Utensils, coffee: Coffee, basket: ShoppingBasket, car: Car, fuel: Fuel, bike: Bike, plane: Plane,
  bag: ShoppingBag, shirt: Shirt, package: Package, receipt: ReceiptText, bulb: Lightbulb, phone: Smartphone,
  repeat: Repeat, health: HeartPulse, fitness: Dumbbell, scissors: Scissors, sparkles: Sparkles, home: House,
  wrench: Wrench, movie: Clapperboard, game: Gamepad2, music: Music, drink: Wine, education: GraduationCap,
  book: BookOpen, gift: Gift, heart: Heart, users: Users, baby: Baby, paw: PawPrint, dice: Dices, bank: Landmark,
  fee: BadgePercent, cash: Banknote, salary: Briefcase, laptop: Laptop, business: Building2, refund: Undo2,
  interest: TrendingUp, trophy: Trophy, coins: HandCoins, key: Key, savings: PiggyBank, transfer: ArrowLeftRight,
  other: Ellipsis,
}

/** A category colour adjusted for the current theme. */
export const tone = (color: string) => `color-mix(in srgb, ${color} var(--cat-mix), #000)`

export function CategoryIcon({ icon, color, size = 44, selected }: {
  icon: string
  color: string
  size?: number
  selected?: boolean
}) {
  // Anything that isn't a known icon name is shown as text (an emoji).
  const Icon = ICONS[icon]
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full leading-none"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.45,
        color: selected ? 'var(--cat-on)' : tone(color),
        background: selected ? tone(color) : `${color}26`,
      }}
    >
      {Icon ? <Icon size={Math.round(size * 0.5)} strokeWidth={2} /> : icon}
    </span>
  )
}
