// One line-icon set for the whole app (lucide). Icons take the colour of the text around them,
// so they follow the light / dark theme. `name` keeps the old icon names used across the pages.
import {
  Award, BarChart3, Bell, Book, BookOpen, Bookmark, Bot, Brain, Camera, Check, ChevronDown, Circle, CircleAlert,
  CircleCheck, CircleHelp, CircleX, ClipboardCheck, ClipboardList, Clock, Code, Download, Dumbbell, Eye, EyeOff,
  File, FileText, Flame, FolderOpen, GraduationCap, Hand, Headphones, Heart, Hourglass, House, IdCard, Image,
  Inbox, Info, KeyRound, Languages, Layers, LayoutDashboard, LayoutGrid, Library, Lightbulb, Lock, Mail,
  Megaphone, Menu, MessageSquare, Mic, MousePointerClick, Notebook, Paperclip, PartyPopper, Pencil, PenLine, Pin,
  Plane, Plus, RefreshCw, Repeat, Rocket, Save, School, Search, Send, Settings, ShieldCheck, Shuffle, Sparkles, Sprout,
  Square, Star, Stethoscope, StickyNote, Target, ThumbsUp, Timer, Trash2, TriangleAlert, Trophy, User, Users,
  Video, Volume2, X, Zap,
} from "lucide-react";

const ICONS = {
  // files and attachments
  file: FileText, attach: Paperclip, attachment: Paperclip, "opened-folder": FolderOpen, folder: FolderOpen,
  document: File, note: StickyNote, notebook: Notebook, clipboard: ClipboardList, "test-passed": ClipboardCheck,
  thumbnails: LayoutGrid, "empty-box": Inbox, save: Save, bookmark: Bookmark, book: BookOpen, "book-open": Book,
  // actions
  multiply: X, close: X, checkmark: Check, "checkmark-yes": CircleCheck, refresh: RefreshCw, edit: Pencil,
  pencil: PenLine, sent: Send, send: Send, "hand-cursor": MousePointerClick, hand: Hand,
  // status
  hourglass: Hourglass, timer: Timer, error: CircleAlert, info: Info, "question-mark": CircleHelp, lock: Lock,
  "thumbs-up": ThumbsUp, "party-popper": PartyPopper, "flexed-biceps": Dumbbell, trophy: Trophy, award: Award,
  fire: Flame, idea: Lightbulb, target: Target, rocket: Rocket, sparkling: Sparkles, bell: Bell,
  // media
  video: Video, headphones: Headphones, microphone: Mic, camera: Camera, translation: Languages,
  // places
  home: House, dashboard: LayoutDashboard, "graduation-cap": GraduationCap, classroom: GraduationCap,
  settings: Settings, exam: ClipboardCheck, hub: Brain, "bar-chart": BarChart3,
  // AI
  bot: Bot, kmate: Bot, chat: MessageSquare, "source-code": Code,
  // people and places
  users: Users, user: User, school: School, family: Users, library: Library, "id-card": IdCard, mail: Mail,
  // marks
  x: X, "x-circle": CircleX, "check-circle": CircleCheck, alert: TriangleAlert, warning: TriangleAlert,
  pin: Pin, search: Search, trash: Trash2, heart: Heart, "heart-filled": Heart, star: Star, "star-filled": Star,
  shield: ShieldCheck, key: KeyRound, eye: Eye, "eye-off": EyeOff, menu: Menu, "chevron-down": ChevronDown,
  "dot-green": Circle, "dot-red": Circle, dot: Circle,
  // study
  pen: PenLine, image: Image, download: Download, stop: Square, volume: Volume2, clock: Clock, megaphone: Megaphone,
  plus: Plus, stethoscope: Stethoscope, plane: Plane, sprout: Sprout, zap: Zap, cards: Layers, shuffle: Shuffle, repeat: Repeat,
};

// Filled marks (a saved star, a liked heart, a status dot) and their colours.
const FILLED = { "star-filled": "#F59E0B", "heart-filled": "var(--danger)", "dot-green": "var(--success)", "dot-red": "var(--danger)" };

export default function Icon({ name, size = 20, alt = "", style, strokeWidth = 1.9 }) {
  const Glyph = ICONS[name] || Sparkles;
  const fill = FILLED[name];
  const dot = name?.startsWith("dot");
  return (
    <Glyph
      size={dot ? "0.7em" : size}
      strokeWidth={strokeWidth}
      fill={fill ? "currentColor" : "none"}
      aria-hidden={alt ? undefined : true}
      aria-label={alt || undefined}
      role={alt ? "img" : undefined}
      style={{ display: "inline-block", verticalAlign: dot ? "0" : "-0.125em", flexShrink: 0, ...(fill ? { color: fill } : {}), ...style }}
    />
  );
}
