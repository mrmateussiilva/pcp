import {
  Calendar,
  Download,
  File,
  FileArchive,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  HardDrive,
  Home,
  Monitor,
} from "lucide-react";
import {
  ARCHIVE_EXTS,
  CODE_EXTS,
  DOC_EXTS,
  ExplorerItem,
  IMAGE_EXTS,
  SHEET_EXTS,
} from "./types";

export function ItemIcon({ item, className = "w-4 h-4" }: { item: ExplorerItem; className?: string }) {
  if (item.eh_pasta) {
    return <Folder className={`${className} text-amber-500 dark:text-amber-400 fill-amber-500/20`} />;
  }
  const ext = item.extensao;
  if (IMAGE_EXTS.has(ext)) {
    return <FileImage className={`${className} text-blue-600 dark:text-blue-400`} />;
  }
  if (ext === "pdf") {
    return <FileText className={`${className} text-red-600 dark:text-red-400`} />;
  }
  if (SHEET_EXTS.has(ext)) {
    return <FileSpreadsheet className={`${className} text-emerald-600 dark:text-emerald-400`} />;
  }
  if (CODE_EXTS.has(ext)) {
    return <FileCode className={`${className} text-violet-600 dark:text-violet-400`} />;
  }
  if (ARCHIVE_EXTS.has(ext)) {
    return <FileArchive className={`${className} text-amber-600 dark:text-amber-400`} />;
  }
  if (DOC_EXTS.has(ext)) {
    return <FileText className={`${className} text-slate-600 dark:text-zinc-400`} />;
  }
  return <File className={`${className} text-slate-400 dark:text-zinc-500`} />;
}

export function RaizIcon({ icone, className = "w-3.5 h-3.5" }: { icone: string; className?: string }) {
  switch (icone) {
    case "calendar":
      return <Calendar className={`${className} text-blue-600 dark:text-blue-400`} />;
    case "desktop":
      return <Monitor className={`${className} text-slate-500 dark:text-zinc-400`} />;
    case "download":
      return <Download className={`${className} text-emerald-600 dark:text-emerald-400`} />;
    case "home":
      return <Home className={`${className} text-slate-500 dark:text-zinc-400`} />;
    case "image":
      return <FileImage className={`${className} text-blue-500 dark:text-blue-400`} />;
    case "harddrive":
      return <HardDrive className={`${className} text-slate-600 dark:text-zinc-400`} />;
    default:
      return <Folder className={`${className} text-amber-500 dark:text-amber-400`} />;
  }
}

