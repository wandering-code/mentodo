import {
  Baby, Bike, BookOpen, Brain, Briefcase, Bug, Building2, Calendar, Camera, Car, ChefHat, ClipboardList, Code, Dumbbell, FileText, FlaskConical,
  Folder, Folders, Gamepad2, Globe, GraduationCap, Heart, House, KeyRound, Leaf, Library, Lightbulb, Link, ListChecks, Lock, Mail, Music,
  Package, Palette, PawPrint, PiggyBank, Pin, Plane, Receipt, Rocket, Server, Settings, ShoppingCart, Smartphone, Sparkles, Sprout,
  Stethoscope, Target, Terminal, Trophy, Users, Wallet, Wrench,
} from 'lucide-react'

/* Iconos propios de proyectos y apuntes. En la base de datos se guarda la
   clave («rocket»), no el componente; antes se guardaban emojis, y los que
   queden de entonces se traducen con LEGACY (la migración de la base de
   datos ya los convierte, esto es por si llega alguno de una copia vieja). */
export const ICONS = {
  folder: Folder,
  rocket: Rocket,
  lightbulb: Lightbulb,
  house: House,
  briefcase: Briefcase,
  library: Library,
  target: Target,
  flask: FlaskConical,
  palette: Palette,
  piggy: PiggyBank,
  dumbbell: Dumbbell,
  plane: Plane,
  sprout: Sprout,
  gamepad: Gamepad2,
  camera: Camera,
  wrench: Wrench,
  heart: Heart,
  chef: ChefHat,
  music: Music,
  brain: Brain,
  globe: Globe,
  code: Code,
  terminal: Terminal,
  server: Server,
  smartphone: Smartphone,
  users: Users,
  building: Building2,
  graduation: GraduationCap,
  book: BookOpen,
  cart: ShoppingCart,
  wallet: Wallet,
  car: Car,
  bike: Bike,
  baby: Baby,
  paw: PawPrint,
  health: Stethoscope,
  leaf: Leaf,
  trophy: Trophy,
  sparkles: Sparkles,
  file: FileText,
  pin: Pin,
  key: KeyRound,
  lock: Lock,
  clipboard: ClipboardList,
  checklist: ListChecks,
  bug: Bug,
  folders: Folders,
  settings: Settings,
  receipt: Receipt,
  link: Link,
  calendar: Calendar,
  package: Package,
  mail: Mail,
}

export const PROJECT_ICONS = [
  'folder', 'rocket', 'lightbulb', 'house', 'briefcase', 'library', 'target', 'flask', 'palette', 'piggy', 'dumbbell', 'plane',
  'sprout', 'gamepad', 'camera', 'wrench', 'heart', 'chef', 'music', 'brain', 'globe', 'code', 'server', 'users',
  'building', 'graduation', 'cart', 'car', 'paw', 'health', 'trophy', 'sparkles',
]
export const NOTE_ICONS = [
  'file', 'pin', 'key', 'lock', 'rocket', 'wrench', 'clipboard', 'checklist', 'bug', 'library', 'lightbulb', 'folders',
  'settings', 'receipt', 'link', 'calendar', 'package', 'flask', 'terminal', 'mail', 'globe', 'users', 'wallet', 'house',
]

// Lo que había antes (emojis) → clave nueva. El mismo mapa está en la
// migración del backend (c4e8a2d17f31_iconos_propios)
export const LEGACY = {
  '📁': 'folder', '🚀': 'rocket', '💡': 'lightbulb', '🏠': 'house', '💼': 'briefcase', '📚': 'library', '🎯': 'target', '🧪': 'flask',
  '🎨': 'palette', '💰': 'piggy', '🏋️': 'dumbbell', '🏋': 'dumbbell', '✈️': 'plane', '✈': 'plane', '🌱': 'sprout', '🎮': 'gamepad',
  '📷': 'camera', '🛠️': 'wrench', '🛠': 'wrench', '❤️': 'heart', '❤': 'heart', '🍳': 'chef', '🎵': 'music', '🧠': 'brain',
  '📝': 'file', '📌': 'pin', '🔑': 'key', '📋': 'clipboard', '🐞': 'bug', '🗂️': 'folders', '🗂': 'folders', '⚙️': 'settings',
  '⚙': 'settings', '🧾': 'receipt', '🔗': 'link', '🗓️': 'calendar', '🗓': 'calendar', '📦': 'package', '🌐': 'globe',
}

export function iconOf(value, fallback = 'folder') {
  return ICONS[value] || ICONS[LEGACY[value]] || ICONS[fallback]
}
