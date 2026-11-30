"use client";

/**
 * GRAM's icon set: Phosphor, behind the call signature the app already speaks.
 *
 * Every screen used to import from `lucide-react`, so the API kept here is lucide's — `size`,
 * `className`, and `fill="currentColor"` for the "on" state of a toggle. Phosphor draws each
 * glyph in several weights from one master, which is what lets an idle control be a hairline
 * outline and the same control, once pressed, a solid shape: a liked heart, a saved bookmark,
 * the active tab in the dock. Lucide could only fake that by filling a stroked path.
 *
 * Weight rules, applied here once instead of at 300 call sites:
 * - `fill` set to anything but `none` → `fill` (the toggled-on glyph).
 * - an explicit `weight` always wins.
 * - 14px and below → `bold`, because a regular stroke under 1px disappears on a dark canvas.
 * - a heavy lucide `strokeWidth` (≥ 2.4) → `bold`; everything else → `regular`.
 */
import { forwardRef, type ComponentPropsWithoutRef } from "react";
import type { Icon as PhosphorIcon, IconWeight } from "@phosphor-icons/react";
import {
  ArrowBendUpRight,
  ArrowCounterClockwise,
  ArrowDown as PhArrowDown,
  ArrowLeft as PhArrowLeft,
  ArrowRight as PhArrowRight,
  ArrowSquareOut,
  ArrowUUpLeft,
  ArrowUp as PhArrowUp,
  ArrowUpRight as PhArrowUpRight,
  ArrowsClockwise,
  ArrowsOut,
  At,
  Bell as PhBell,
  BellSlash,
  BookOpen as PhBookOpen,
  BookmarkSimple,
  Calendar as PhCalendar,
  CalendarBlank,
  CalendarCheck,
  Camera as PhCamera,
  CaretDown,
  CaretLeft,
  CaretRight,
  ChatCenteredText,
  ChatCircle,
  ChatTeardropDots,
  Chats,
  Check as PhCheck,
  CheckCircle,
  Checks,
  CircleNotch,
  Clock as PhClock,
  ClockCounterClockwise,
  Compass as PhCompass,
  Copy as PhCopy,
  Crown as PhCrown,
  DotsThree,
  DownloadSimple,
  EnvelopeSimpleOpen,
  Eye as PhEye,
  EyeSlash,
  FileArchive as PhFileArchive,
  FileCode,
  FileText as PhFileText,
  FileX,
  FilmStrip,
  Flag as PhFlag,
  FloppyDisk,
  Gavel as PhGavel,
  Gift as PhGift,
  Globe as PhGlobe,
  Hash as PhHash,
  Heart as PhHeart,
  Image as PhImage,
  ImageBroken,
  ImageSquare,
  Info as PhInfo,
  Key,
  Lifebuoy,
  Link as PhLink,
  LinkSimple,
  ListNumbers,
  Lock as PhLock,
  LockKey,
  MagnifyingGlass,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  MapPin as PhMapPin,
  Medal,
  Moon as PhMoon,
  NotePencil,
  Palette as PhPalette,
  ChartLineUp as PhChartLineUp,
  ShieldChevron as PhShieldChevron,
  GithubLogo as PhGithubLogo,
  YoutubeLogo as PhYoutubeLogo,
  InstagramLogo as PhInstagramLogo,
  DiscordLogo as PhDiscordLogo,
  TwitchLogo as PhTwitchLogo,
  SpotifyLogo as PhSpotifyLogo,
  TiktokLogo as PhTiktokLogo,
  XLogo as PhXLogo,
  TelegramLogo as PhTelegramLogo,
  PaperPlaneTilt,
  Paperclip as PhPaperclip,
  Pause as PhPause,
  PencilLine,
  PencilSimple,
  Phone as PhPhone,
  Play as PhPlay,
  Plus as PhPlus,
  Prohibit,
  PushPin,
  QrCode as PhQrCode,
  Question,
  Receipt as PhReceipt,
  Scales,
  SealCheck,
  ShareNetwork,
  ShieldCheck as PhShieldCheck,
  ShoppingBag as PhShoppingBag,
  SignOut,
  SlidersHorizontal as PhSlidersHorizontal,
  Smiley,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  SpinnerGap,
  Star as PhStar,
  Sun as PhSun,
  Tag as PhTag,
  Trash,
  Trophy as PhTrophy,
  User as PhUser,
  UserCircle,
  UserCirclePlus,
  UserPlus as PhUserPlus,
  Users as PhUsers,
  UsersThree,
  Warning,
  WarningCircle,
  Wrench as PhWrench,
  X as PhX,
  Archive as PhArchive,
  BoxArrowUp as PhBoxArrowUp,
  ArrowDownLeft as PhArrowDownLeft,
  Waveform as PhWaveform,
  ChartBar as PhChartBar,
  BellRinging as PhBellRinging,
  TextB as PhTextB,
  PaintBrush as PhPaintBrush,
  Broom as PhBroom,
  CheckSquare as PhCheckSquare,
  Code as PhCode,
  CodeSimple as PhCodeSimple,
  CreditCard as PhCreditCard,
  PencilSimpleLine as PhPencilSimpleLine,
  Eraser as PhEraser,
  Fire as PhFire,
  ShareFat as PhShareFat,
  Gauge as PhGauge,
  Diamond as PhDiamond,
  GridNine as PhGridNine,
  Hand as PhHand,
  HandCoins as PhHandCoins,
  House as PhHouse,
  TextItalic as PhTextItalic,
  Translate as PhTranslate,
  EnvelopeOpen as PhEnvelopeOpen,
  Megaphone as PhMegaphone,
  List as PhList,
  Microphone as PhMicrophone,
  DotsThreeVertical as PhDotsThreeVertical,
  MusicNotes as PhMusicNotes,
  PushPinSlash as PhPushPinSlash,
  Plug as PhPlug,
  Repeat as PhRepeat,
  ArrowBendUpLeft as PhArrowBendUpLeft,
  Scan as PhScan,
  GearSix as PhGearSix,
  Shield as PhShield,
  ShieldWarning as PhShieldWarning,
  Storefront as PhStorefront,
  TextStrikethrough as PhTextStrikethrough,
  Timer as PhTimer,
  TextUnderline as PhTextUnderline,
  UploadSimple as PhUploadSimple,
  UserMinus as PhUserMinus,
  VideoCamera as PhVideoCamera,
  Wallet as PhWallet,
  Snowflake as PhSnowflake,
  Buildings as PhBuildings,
  MagicWand as PhMagicWand,
  DiceFive as PhDiceFive,
  ArrowsLeftRight as PhArrowsLeftRight,
  Hammer as PhHammer,
  Sticker as PhSticker
} from "@phosphor-icons/react";

export type IconProps = Omit<ComponentPropsWithoutRef<"svg">, "fill"> & {
  size?: number | string;
  /** lucide's toggle idiom: anything but `none` draws the solid glyph. */
  fill?: string;
  /** Accepted for lucide compatibility; only a heavy stroke changes the weight. */
  strokeWidth?: number | string;
  absoluteStrokeWidth?: boolean;
  weight?: IconWeight;
  color?: string;
  mirrored?: boolean;
};

function pickWeight({ fill, strokeWidth, size, weight }: IconProps): IconWeight {
  if (weight) return weight;
  if (fill && fill !== "none" && fill !== "transparent") return "fill";
  const numeric = typeof size === "number" ? size : Number.parseFloat(String(size ?? 24));
  if (Number.isFinite(numeric) && numeric <= 14) return "bold";
  if (Number(strokeWidth) >= 2.4) return "bold";
  return "regular";
}

function icon(Glyph: PhosphorIcon, name: string) {
  const Wrapped = forwardRef<SVGSVGElement, IconProps>(function GramIcon(props, ref) {
    const { fill, strokeWidth, absoluteStrokeWidth, weight, size = 24, ...rest } = props;
    void absoluteStrokeWidth;
    return (
      <Glyph
        ref={ref}
        size={size}
        weight={pickWeight({ fill, strokeWidth, size, weight })}
        aria-hidden={rest["aria-label"] ? undefined : true}
        {...rest}
      />
    );
  });
  Wrapped.displayName = name;
  return Wrapped;
}

export const AlertCircle = icon(WarningCircle, "AlertCircle");
export const AlertTriangle = icon(Warning, "AlertTriangle");
export const ArrowDownToLine = icon(DownloadSimple, "ArrowDownToLine");
export const ArrowDown = icon(PhArrowDown, "ArrowDown");
export const ArrowLeft = icon(PhArrowLeft, "ArrowLeft");
export const ArrowRight = icon(PhArrowRight, "ArrowRight");
export const ArrowUp = icon(PhArrowUp, "ArrowUp");
export const ArrowUpRight = icon(PhArrowUpRight, "ArrowUpRight");
export const AtSign = icon(At, "AtSign");
export const Award = icon(Medal, "Award");
export const BadgeCheck = icon(SealCheck, "BadgeCheck");
export const Ban = icon(Prohibit, "Ban");
export const Bell = icon(PhBell, "Bell");
export const BellOff = icon(BellSlash, "BellOff");
export const BookOpen = icon(PhBookOpen, "BookOpen");
export const Bookmark = icon(BookmarkSimple, "Bookmark");
export const Calendar = icon(PhCalendar, "Calendar");
export const CalendarClock = icon(CalendarCheck, "CalendarClock");
export const CalendarDays = icon(CalendarBlank, "CalendarDays");
export const Camera = icon(PhCamera, "Camera");
export const Check = icon(PhCheck, "Check");
export const CheckCheck = icon(Checks, "CheckCheck");
export const CheckCircle2 = icon(CheckCircle, "CheckCircle2");
export const ChevronDown = icon(CaretDown, "ChevronDown");
export const ChevronLeft = icon(CaretLeft, "ChevronLeft");
export const ChevronRight = icon(CaretRight, "ChevronRight");
export const CircleHelp = icon(Question, "CircleHelp");
export const Clock = icon(PhClock, "Clock");
export const Compass = icon(PhCompass, "Compass");
export const Copy = icon(PhCopy, "Copy");
export const CornerUpRight = icon(ArrowBendUpRight, "CornerUpRight");
export const Crown = icon(PhCrown, "Crown");
export const Download = icon(DownloadSimple, "Download");
export const ExternalLink = icon(ArrowSquareOut, "ExternalLink");
export const Eye = icon(PhEye, "Eye");
export const EyeOff = icon(EyeSlash, "EyeOff");
export const FileArchive = icon(PhFileArchive, "FileArchive");
export const FileCode2 = icon(FileCode, "FileCode2");
export const FileText = icon(PhFileText, "FileText");
export const FileWarning = icon(FileX, "FileWarning");
export const Film = icon(FilmStrip, "Film");
export const Flag = icon(PhFlag, "Flag");
export const Gavel = icon(PhGavel, "Gavel");
export const Gift = icon(PhGift, "Gift");
export const Globe = icon(PhGlobe, "Globe");
export const Hash = icon(PhHash, "Hash");
export const Heart = icon(PhHeart, "Heart");
export const History = icon(ClockCounterClockwise, "History");
export const Image = icon(PhImage, "Image");
export const ImageIcon = Image;
export const ImageOff = icon(ImageBroken, "ImageOff");
export const ImagePlus = icon(ImageSquare, "ImagePlus");
export const Info = icon(PhInfo, "Info");
export const KeyRound = icon(Key, "KeyRound");
export const LifeBuoy = icon(Lifebuoy, "LifeBuoy");
export const Link = icon(LinkSimple, "Link");
export const Link2 = icon(PhLink, "Link2");
export const ListOrdered = icon(ListNumbers, "ListOrdered");
export const Loader2 = icon(SpinnerGap, "Loader2");
export const LoaderCircle = icon(CircleNotch, "LoaderCircle");
export const Lock = icon(PhLock, "Lock");
export const LockKeyhole = icon(LockKey, "LockKeyhole");
export const LogOut = icon(SignOut, "LogOut");
export const MailCheck = icon(EnvelopeSimpleOpen, "MailCheck");
export const MapPin = icon(PhMapPin, "MapPin");
export const Maximize2 = icon(ArrowsOut, "Maximize2");
export const MessageCircle = icon(ChatCircle, "MessageCircle");
export const MessageSquare = icon(ChatCenteredText, "MessageSquare");
export const MessageSquarePlus = icon(ChatTeardropDots, "MessageSquarePlus");
export const MessagesSquare = icon(Chats, "MessagesSquare");
export const Moon = icon(PhMoon, "Moon");
export const MoreHorizontal = icon(DotsThree, "MoreHorizontal");
export const NotebookPen = icon(NotePencil, "NotebookPen");
export const Palette = icon(PhPalette, "Palette");
export const ShareFat = icon(PhShareFat, "ShareFat");
export const ChartLineUp = icon(PhChartLineUp, "ChartLineUp");
export const ShieldChevron = icon(PhShieldChevron, "ShieldChevron");
export const GithubLogo = icon(PhGithubLogo, "GithubLogo");
export const YoutubeLogo = icon(PhYoutubeLogo, "YoutubeLogo");
export const InstagramLogo = icon(PhInstagramLogo, "InstagramLogo");
export const DiscordLogo = icon(PhDiscordLogo, "DiscordLogo");
export const TwitchLogo = icon(PhTwitchLogo, "TwitchLogo");
export const SpotifyLogo = icon(PhSpotifyLogo, "SpotifyLogo");
export const TiktokLogo = icon(PhTiktokLogo, "TiktokLogo");
export const XLogo = icon(PhXLogo, "XLogo");
export const TelegramLogo = icon(PhTelegramLogo, "TelegramLogo");
export const Paperclip = icon(PhPaperclip, "Paperclip");
export const Pause = icon(PhPause, "Pause");
export const PenLine = icon(PencilLine, "PenLine");
export const Pencil = icon(PencilSimple, "Pencil");
export const Phone = icon(PhPhone, "Phone");
export const Pin = icon(PushPin, "Pin");
export const Play = icon(PhPlay, "Play");
export const Plus = icon(PhPlus, "Plus");
export const QrCode = icon(PhQrCode, "QrCode");
export const Receipt = icon(PhReceipt, "Receipt");
export const RefreshCw = icon(ArrowsClockwise, "RefreshCw");
export const RotateCcw = icon(ArrowCounterClockwise, "RotateCcw");
export const Save = icon(FloppyDisk, "Save");
export const Scale = icon(Scales, "Scale");
export const Search = icon(MagnifyingGlass, "Search");
export const Send = icon(PaperPlaneTilt, "Send");
export const Share2 = icon(ShareNetwork, "Share2");
export const ShieldCheck = icon(PhShieldCheck, "ShieldCheck");
export const ShoppingBag = icon(PhShoppingBag, "ShoppingBag");
export const SlidersHorizontal = icon(PhSlidersHorizontal, "SlidersHorizontal");
export const Smile = icon(Smiley, "Smile");
export const Sparkles = icon(Sparkle, "Sparkles");
export const Star = icon(PhStar, "Star");
export const Sun = icon(PhSun, "Sun");
export const Tag = icon(PhTag, "Tag");
export const Trash2 = icon(Trash, "Trash2");
export const Trophy = icon(PhTrophy, "Trophy");
export const Undo2 = icon(ArrowUUpLeft, "Undo2");
export const User = icon(PhUser, "User");
export const UserPlus = icon(PhUserPlus, "UserPlus");
export const UserRound = icon(UserCircle, "UserRound");
export const UserRoundPlus = icon(UserCirclePlus, "UserRoundPlus");
export const Users = icon(PhUsers, "Users");
export const UsersRound = icon(UsersThree, "UsersRound");
export const Volume2 = icon(SpeakerHigh, "Volume2");
export const VolumeX = icon(SpeakerSlash, "VolumeX");
export const Wrench = icon(PhWrench, "Wrench");
export const X = icon(PhX, "X");
export const Dices = icon(PhDiceFive, "Dices");
export const ArrowLeftRight = icon(PhArrowsLeftRight, "ArrowLeftRight");
export const Hammer = icon(PhHammer, "Hammer");
export const Sticker = icon(PhSticker, "Sticker");
export const ZoomIn = icon(MagnifyingGlassPlus, "ZoomIn");
export const ZoomOut = icon(MagnifyingGlassMinus, "ZoomOut");
export const Archive = icon(PhArchive, "Archive");
export const ArchiveRestore = icon(PhBoxArrowUp, "ArchiveRestore");
export const ArrowDownLeft = icon(PhArrowDownLeft, "ArrowDownLeft");
export const AudioLines = icon(PhWaveform, "AudioLines");
export const BarChart3 = icon(PhChartBar, "BarChart3");
export const BellDot = icon(PhBellRinging, "BellDot");
export const Bold = icon(PhTextB, "Bold");
export const Brush = icon(PhPaintBrush, "Brush");
export const BrushCleaning = icon(PhBroom, "BrushCleaning");
export const ChartColumn = icon(PhChartBar, "ChartColumn");
export const CheckSquare = icon(PhCheckSquare, "CheckSquare");
export const Code = icon(PhCode, "Code");
export const Code2 = icon(PhCodeSimple, "Code2");
export const CreditCard = icon(PhCreditCard, "CreditCard");
export const Edit3 = icon(PhPencilSimpleLine, "Edit3");
export const Eraser = icon(PhEraser, "Eraser");
export const Flame = icon(PhFire, "Flame");
export const Forward = icon(PhShareFat, "Forward");
export const Gauge = icon(PhGauge, "Gauge");
export const Gem = icon(PhDiamond, "Gem");
export const Grid3X3 = icon(PhGridNine, "Grid3X3");
export const Hand = icon(PhHand, "Hand");
export const HandCoins = icon(PhHandCoins, "HandCoins");
export const Home = icon(PhHouse, "Home");
export const Italic = icon(PhTextItalic, "Italic");
export const Languages = icon(PhTranslate, "Languages");
export const MailOpen = icon(PhEnvelopeOpen, "MailOpen");
export const Megaphone = icon(PhMegaphone, "Megaphone");
export const Menu = icon(PhList, "Menu");
export const Mic = icon(PhMicrophone, "Mic");
export const MoreVertical = icon(PhDotsThreeVertical, "MoreVertical");
export const Music2 = icon(PhMusicNotes, "Music2");
export const PinOff = icon(PhPushPinSlash, "PinOff");
export const Plug = icon(PhPlug, "Plug");
export const Repeat2 = icon(PhRepeat, "Repeat2");
export const Reply = icon(PhArrowBendUpLeft, "Reply");
export const ScanLine = icon(PhScan, "ScanLine");
export const Settings = icon(PhGearSix, "Settings");
export const Shield = icon(PhShield, "Shield");
export const ShieldAlert = icon(PhShieldWarning, "ShieldAlert");
export const SmilePlus = icon(Smiley, "SmilePlus");
export const Store = icon(PhStorefront, "Store");
export const Strikethrough = icon(PhTextStrikethrough, "Strikethrough");
export const Timer = icon(PhTimer, "Timer");
export const Underline = icon(PhTextUnderline, "Underline");
export const Upload = icon(PhUploadSimple, "Upload");
export const UserMinus = icon(PhUserMinus, "UserMinus");
export const Users2 = icon(PhUsers, "Users2");
export const Video = icon(PhVideoCamera, "Video");
export const WalletCards = icon(PhWallet, "WalletCards");
export const Buildings = icon(PhBuildings, "Buildings");
export const Snowflake = icon(PhSnowflake, "Snowflake");
export const WandSparkles = icon(PhMagicWand, "WandSparkles");
