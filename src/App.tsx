import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from "@tauri-apps/plugin-notification";
import {
  BarChart3,
  CalendarClock,
  FileText,
  Flame,
  FolderOpen,
  FolderTree,
  HardDrive,
  Info,
  Keyboard,
  LayoutGrid,
  MessageSquare,
  Moon,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  Scissors,
  ShoppingBag,
  Sun,
  Terminal,
} from "lucide-react";
import "./App.css";
import { MODULOS, ModuloId } from "./modules/registry";
import { ShortcutProvider, isEditableTarget } from "./hooks/useShortcuts";
import { CommandPalette } from "./components/CommandPalette";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { UpdateModal } from "./components/UpdateModal";
import { UpdaterProvider, useUpdater } from "./hooks/useUpdater";
import { HomePage } from "./pages/HomePage";

const PastasDiaPage = lazy(() => import("./pages/PastasDiaPage").then((m) => ({ default: m.PastasDiaPage })));
const ExplorerPage = lazy(() => import("./pages/ExplorerPage").then((m) => ({ default: m.ExplorerPage })));
const TiffProcessorPage = lazy(() => import("./pages/TiffProcessorPage").then((m) => ({ default: m.TiffProcessorPage })));
const BolsinhasPage = lazy(() => import("./pages/BolsinhasPage").then((m) => ({ default: m.BolsinhasPage })));
const CortadorPage = lazy(() => import("./pages/CortadorPage").then((m) => ({ default: m.CortadorPage })));
const ConsumoPage = lazy(() => import("./pages/ConsumoPage").then((m) => ({ default: m.ConsumoPage })));
const ShopeePage = lazy(() => import("./pages/ShopeePage").then((m) => ({ default: m.ShopeePage })));
const PlanejamentoPage = lazy(() => import("./pages/PlanejamentoPage").then((m) => ({ default: m.PlanejamentoPage })));
const CalandragemPage = lazy(() => import("./pages/CalandragemPage").then((m) => ({ default: m.CalandragemPage })));
const NotepadPage = lazy(() => import("./pages/NotepadPage").then((m) => ({ default: m.NotepadPage })));
const WhatsappPage = lazy(() => import("./pages/WhatsappPage").then((m) => ({ default: m.WhatsappPage })));
const AboutPage = lazy(() => import("./pages/AboutPage").then((m) => ({ default: m.AboutPage })));

const GRUPOS = ["DIA A DIA", "PRODUÇÃO", "COMUNICAÇÃO"] as const;
const NAV_ORDER: (ModuloId | "about")[] = ["inicio", ...MODULOS.map((m) => m.id), "about"];

export function ModuleIcon({ id, className = "w-4 h-4" }: { id: ModuloId; className?: string }) {
  switch (id) {
    case "inicio":
      return <LayoutGrid className={className} />;
    case "pastas":
      return <FolderTree className={className} />;
    case "explorer":
      return <FolderOpen className={className} />;
    case "tiff":
      return <Printer className={className} />;
    case "bolsinhas":
      return <ShoppingBag className={className} />;
    case "cortador":
      return <Scissors className={className} />;
    case "consumo":
      return <BarChart3 className={className} />;
    case "shopee":
      return <PackageCheck className={className} />;
    case "planejamento":
      return <CalendarClock className={className} />;
    case "calandragem":
      return <Flame className={className} />;
    case "notepad":
      return <FileText className={className} />;
    case "whatsapp":
      return <MessageSquare className={className} />;
  }
}

export type StatusInfo = { text: string; cor: "green" | "amber" };

function AppContent() {
  const { update, openModal: openUpdaterModal, modalOpen: updaterOpen } = useUpdater();
  const [atual, setAtual] = useState<ModuloId | "about">("inicio");
  const [dark, setDark] = useState<boolean>(() => {
    return localStorage.getItem("pcp-theme") === "dark";
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    return localStorage.getItem("pcp-sidebar") === "collapsed";
  });
  const [statusMap, setStatusMap] = useState<Partial<Record<ModuloId, StatusInfo>>>({});
  const [zapNaoLidas, setZapNaoLidas] = useState<number>(0);
  const atualRef = useRef<ModuloId | "about">("inicio");
  useEffect(() => {
    atualRef.current = atual;
  }, [atual]);
  const [driveBase, setDriveBase] = useState<string>("Z:\\");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const toggleTheme = useCallback(() => setDark((d) => !d), []);
  const toggleSidebar = useCallback(() => setSidebarCollapsed((c) => !c), []);

  useEffect(() => {
    localStorage.setItem("pcp-sidebar", sidebarCollapsed ? "collapsed" : "expanded");
  }, [sidebarCollapsed]);

  const nextTab = useCallback(() => {
    setAtual((cur) => {
      const idx = NAV_ORDER.indexOf(cur);
      return NAV_ORDER[(idx + 1) % NAV_ORDER.length];
    });
  }, []);

  const prevTab = useCallback(() => {
    setAtual((cur) => {
      const idx = NAV_ORDER.indexOf(cur);
      return NAV_ORDER[(idx - 1 + NAV_ORDER.length) % NAV_ORDER.length];
    });
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add("dark");
      localStorage.setItem("pcp-theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("pcp-theme", "light");
    }
  }, [dark]);

  useEffect(() => {
    invoke<{ base: string }>("get_config").then((cfg) => {
      if (cfg?.base) setDriveBase(cfg.base);
    });

    invoke<{ rodando: boolean }>("notepad_status").then((st) => {
      setStatusMap((prev) => ({
        ...prev,
        notepad: st.rodando ? { text: "HTTP/WS :8766", cor: "green" } : undefined,
      }));
    });
    invoke<{ rodando: boolean; porta: number }>("whatsapp_status").then((st) => {
      setStatusMap((prev) => ({
        ...prev,
        whatsapp: st.rodando
          ? { text: `HOOK :${st.porta}`, cor: "green" }
          : undefined,
      }));
    });
    invoke<{ monitorando: boolean }>("tiff_status").then((st) => {
      setStatusMap((prev) => ({
        ...prev,
        tiff: st.monitorando ? { text: "WATCHER ATIVO", cor: "green" } : undefined,
      }));
    });
    invoke<{ monitorando: boolean; varrendo: boolean }>("bolsinhas_status").then((st) => {
      setStatusMap((prev) => ({
        ...prev,
        bolsinhas: st.varrendo
          ? { text: "VARRENDO...", cor: "amber" }
          : st.monitorando
            ? { text: "WATCHER ATIVO", cor: "green" }
            : undefined,
      }));
    });
    invoke<{ rodando: boolean; porta: number }>("calandragem_status").then((st) => {
      setStatusMap((prev) => ({
        ...prev,
        calandragem: st.rodando ? { text: `SRV :${st.porta}`, cor: "green" } : undefined,
      }));
    });
    invoke<{ monitorando: boolean }>("consumo_status").then((st) => {
      setStatusMap((prev) => ({
        ...prev,
        consumo: st.monitorando ? { text: "OBSERVANDO", cor: "green" } : undefined,
      }));
    });
    invoke<{ nao_lidas: number }[]>("whatsapp_listar_chats")
      .then((lista) => setZapNaoLidas(lista.reduce((acc, c) => acc + (c.nao_lidas || 0), 0)))
      .catch(() => {});

    const unNote = listen<{ rodando: boolean }>("notepad-estado", (e) => {
      setStatusMap((prev) => ({
        ...prev,
        notepad: e.payload.rodando
          ? { text: "HTTP/WS :8766", cor: "green" }
          : undefined,
      }));
    });
    const unZap = listen<{ rodando: boolean; porta: number }>("whatsapp-status", (e) => {
      setStatusMap((prev) => ({
        ...prev,
        whatsapp: e.payload.rodando
          ? { text: `HOOK :${e.payload.porta}`, cor: "green" }
          : undefined,
      }));
    });
    const unTiff = listen<{ monitorando: boolean }>("tiff-status", (e) => {
      setStatusMap((prev) => ({
        ...prev,
        tiff: e.payload.monitorando
          ? { text: "WATCHER ATIVO", cor: "green" }
          : undefined,
      }));
    });
    const unBol = listen<{ monitorando: boolean; varrendo: boolean }>(
      "bolsinhas-status",
      (e) => {
        setStatusMap((prev) => ({
          ...prev,
          bolsinhas: e.payload.varrendo
            ? { text: "VARRENDO...", cor: "amber" }
            : e.payload.monitorando
              ? { text: "WATCHER ATIVO", cor: "green" }
              : undefined,
        }));
      }
    );
    const unCort = listen<boolean>("cortador-status", (e) => {
      setStatusMap((prev) => ({
        ...prev,
        cortador: e.payload ? { text: "CORTANDO...", cor: "amber" } : undefined,
      }));
    });
    const unShopee = listen<{ monitorando: boolean; executando: boolean }>(
      "shopee-status",
      (e) => {
        setStatusMap((prev) => ({
          ...prev,
          shopee: e.payload.executando
            ? { text: "RENDERIZANDO...", cor: "amber" }
            : e.payload.monitorando
              ? { text: "WATCHER ATIVO", cor: "green" }
              : undefined,
        }));
      }
    );

    const unCal = listen<{ rodando: boolean; porta: number }>(
      "calandragem-status",
      (e) => {
        setStatusMap((prev) => ({
          ...prev,
          calandragem: e.payload.rodando
            ? { text: `SRV :${e.payload.porta}`, cor: "green" }
            : undefined,
        }));
      }
    );
    const unConsumo = listen<{ monitorando: boolean }>(
      "consumo-status",
      (e) => {
        setStatusMap((prev) => ({
          ...prev,
          consumo: e.payload.monitorando
            ? { text: "OBSERVANDO", cor: "green" }
            : undefined,
        }));
      }
    );
    const unZapChats = listen<{ nao_lidas: number }[]>("whatsapp-chats", (e) => {
      setZapNaoLidas(e.payload.reduce((acc, c) => acc + (c.nao_lidas || 0), 0));
    });
    const unZapMsg = listen<{ grupo: string; autor: string; texto: string; from_me?: boolean }>(
      "whatsapp-mensagem",
      async (e) => {
        const m = e.payload;
        if (m.from_me || atualRef.current === "whatsapp") return;
        try {
          let ok = await isPermissionGranted();
          if (!ok) ok = (await requestPermission()) === "granted";
          if (ok) {
            sendNotification({
              title: `WhatsApp • ${m.grupo}`,
              body: m.autor && m.autor !== m.grupo ? `${m.autor}: ${m.texto}` : m.texto,
            });
          }
        } catch {
          /* notificação opcional */
        }
      }
    );

    return () => {
      unNote.then((fn) => fn());
      unZap.then((fn) => fn());
      unTiff.then((fn) => fn());
      unBol.then((fn) => fn());
      unCort.then((fn) => fn());
      unShopee.then((fn) => fn());
      unCal.then((fn) => fn());
      unConsumo.then((fn) => fn());
      unZapChats.then((fn) => fn());
      unZapMsg.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const editable = isEditableTarget(e.target);

      // Paleta de Comandos: Ctrl+K ou Ctrl+P
      if (e.ctrlKey && !e.altKey && !e.shiftKey && (key === "k" || key === "p")) {
        e.preventDefault();
        setHelpOpen(false);
        setPaletteOpen((v) => !v);
        return;
      }

      // Guia de Atalhos: F1, Ctrl+/ ou ? (fora de campos editáveis)
      if (
        e.key === "F1" ||
        (e.ctrlKey && !e.altKey && e.key === "/") ||
        (!e.ctrlKey && !e.altKey && e.key === "?" && !editable)
      ) {
        e.preventDefault();
        setPaletteOpen(false);
        setHelpOpen((v) => !v);
        return;
      }

      // Escape: fecha modais ou tira foco do campo de texto ativo
      if (e.key === "Escape") {
        if (paletteOpen) {
          e.preventDefault();
          setPaletteOpen(false);
          return;
        }
        if (helpOpen) {
          e.preventDefault();
          setHelpOpen(false);
          return;
        }
        if (editable && document.activeElement instanceof HTMLElement) {
          e.preventDefault();
          document.activeElement.blur();
          return;
        }
      }

      // Alternar Tema: Alt+T ou Ctrl+Shift+L
      if ((e.altKey && !e.ctrlKey && !e.shiftKey && key === "t") || (e.ctrlKey && e.shiftKey && !e.altKey && key === "l")) {
        e.preventDefault();
        toggleTheme();
        return;
      }

      // Atualizador: Alt+U
      if (e.altKey && !e.ctrlKey && !e.shiftKey && key === "u") {
        e.preventDefault();
        openUpdaterModal();
        return;
      }

      // Recolher/Expandir Sidebar: Ctrl+B
      if (e.ctrlKey && !e.altKey && !e.shiftKey && key === "b") {
        e.preventDefault();
        toggleSidebar();
        return;
      }

      // Se um modal estiver aberto, não navega entre abas por trás
      if (paletteOpen || helpOpen) return;

      // Navegação circular entre abas: Ctrl+Tab / Ctrl+Shift+Tab ou Alt+Setas
      if (e.ctrlKey && !e.altKey && e.key === "Tab") {
        e.preventDefault();
        if (e.shiftKey) prevTab();
        else nextTab();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.shiftKey) {
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
          e.preventDefault();
          nextTab();
          return;
        }
        if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
          e.preventDefault();
          prevTab();
          return;
        }
        if (key === "h") {
          e.preventDefault();
          setAtual("inicio");
          return;
        }
        if (key === "i") {
          e.preventDefault();
          setAtual("about");
          return;
        }
      }

      // Salto direto: Ctrl+0..9
      if (e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (e.key === "0") {
          e.preventDefault();
          setAtual("inicio");
          return;
        }
        const n = Number(e.key);
        if (n >= 1 && n <= 9 && MODULOS[n - 1]) {
          e.preventDefault();
          setAtual(MODULOS[n - 1].id);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paletteOpen, helpOpen, toggleTheme, toggleSidebar, nextTab, prevTab]);

  const totalAtivos = Object.values(statusMap).filter(Boolean).length;
  const busyJobs: string[] = [];
  if (statusMap.bolsinhas?.cor === "amber") busyJobs.push("Bolsinhas");
  if (statusMap.cortador?.cor === "amber") busyJobs.push("Cortador");
  if (statusMap.shopee?.cor === "amber") busyJobs.push("Shopee");

  return (
    <ShortcutProvider disabled={paletteOpen || helpOpen || updaterOpen}>
      <div className="flex h-screen w-screen overflow-hidden bg-[#f4f5f8] dark:bg-[#09090b] text-slate-800 dark:text-zinc-200 antialiased select-none font-sans flex-col">
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Sidebar Técnica Industrial */}
          <aside
            className={`${sidebarCollapsed ? "w-[54px]" : "w-[224px]"
              } shrink-0 bg-white dark:bg-[#0e0e11] border-r border-slate-200 dark:border-zinc-800 flex flex-col justify-between transition-[width] duration-150`}
          >
            <div className="flex flex-col min-h-0">
              {/* Header da Barra Lateral */}
              <div
                className={`${sidebarCollapsed ? "px-2 py-2.5 justify-center" : "px-3 py-3 justify-between"
                  } border-b border-slate-200 dark:border-zinc-800 flex items-center`}
              >
                {!sidebarCollapsed && (
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-5 h-5 shrink-0 rounded border border-slate-400 dark:border-zinc-700 bg-slate-900 dark:bg-zinc-100 flex items-center justify-center text-white dark:text-slate-900">
                      <Terminal className="w-3 h-3" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold tracking-tight text-slate-900 dark:text-zinc-100 leading-none truncate">
                        PCP CENTRAL
                      </div>
                      <div className="text-[9px] font-mono text-slate-500 dark:text-zinc-500 tracking-wider truncate">
                        SUBLIMAÇÃO // RIP
                      </div>
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={toggleSidebar}
                  className="p-1 rounded text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors"
                  title={sidebarCollapsed ? "Expandir barra lateral (Ctrl+B)" : "Recolher barra lateral (Ctrl+B)"}
                >
                  {sidebarCollapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* Navegação */}
              <nav className={`flex-1 overflow-y-auto ${sidebarCollapsed ? "p-1.5" : "p-2"} space-y-0.5`}>
                <button
                  onClick={() => setAtual("inicio")}
                  title="Centro de Comando (Ctrl+0)"
                  className={`w-full flex items-center ${sidebarCollapsed ? "justify-center px-0 py-2" : "justify-between px-2.5 py-1.5"
                    } rounded text-xs font-medium cursor-pointer transition-colors ${atual === "inicio"
                      ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 shadow-2xs font-semibold"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800/60"
                    }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <ModuleIcon
                      id="inicio"
                      className={`w-3.5 h-3.5 shrink-0 ${atual === "inicio"
                          ? "text-white dark:text-slate-900"
                          : "text-slate-400 dark:text-zinc-500"
                        }`}
                    />
                    {!sidebarCollapsed && <span>Centro de Comando</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <kbd className={`text-[9px] font-mono px-1 rounded ${atual === "inicio" ? "bg-slate-800 dark:bg-zinc-200 text-slate-300 dark:text-zinc-700" : "text-slate-400 dark:text-zinc-600"
                      }`}>^0</kbd>
                  )}
                </button>

                {GRUPOS.map((grupo) => {
                  const itens = MODULOS.filter((m) => m.grupo === grupo);
                  return (
                    <div key={grupo} className={sidebarCollapsed ? "pt-2 mt-1 border-t border-slate-100 dark:border-zinc-800/70" : "pt-3"}>
                      {!sidebarCollapsed && (
                        <div className="px-2.5 pb-1 text-[9px] font-mono font-semibold tracking-wider text-slate-400 dark:text-zinc-500 uppercase">
                          {grupo}
                        </div>
                      )}
                      <div className="space-y-0.5">
                        {itens.map((m) => {
                          const st = statusMap[m.id];
                          const idx = MODULOS.findIndex((x) => x.id === m.id) + 1;
                          const active = atual === m.id;
                          return (
                            <button
                              key={m.id}
                              onClick={() => setAtual(m.id)}
                              title={`${m.nome} (${m.codigo}) — Ctrl+${idx}${st ? ` • ${st.text}` : ""}`}
                              className={`relative w-full flex items-center ${sidebarCollapsed ? "justify-center px-0 py-2" : "justify-between px-2.5 py-1.5"
                                } rounded text-xs cursor-pointer transition-colors ${active
                                  ? "bg-slate-900 dark:bg-zinc-100 text-white dark:text-slate-900 font-semibold shadow-2xs"
                                  : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800/60 font-medium"
                                }`}
                            >
                              <span className="flex items-center gap-2 truncate">
                                <ModuleIcon
                                  id={m.id}
                                  className={`w-3.5 h-3.5 shrink-0 ${active
                                      ? "text-white dark:text-slate-900"
                                      : "text-slate-400 dark:text-zinc-500"
                                    }`}
                                />
                                {!sidebarCollapsed && <span className="truncate">{m.nome}</span>}
                              </span>
                              {sidebarCollapsed ? (
                                m.id === "whatsapp" && zapNaoLidas > 0 ? (
                                  <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-emerald-600 text-white font-mono text-[8px] font-bold flex items-center justify-center tabular-nums">
                                    {zapNaoLidas > 9 ? "9+" : zapNaoLidas}
                                  </span>
                                ) : (
                                  st && (
                                    <span
                                      className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${st.cor === "amber" ? "bg-amber-500" : "bg-emerald-500"
                                        } animate-pulse`}
                                    />
                                  )
                                )
                              ) : (
                                <div className="flex items-center gap-1.5 shrink-0 ml-1">
                                  {m.id === "whatsapp" && zapNaoLidas > 0 && (
                                    <span className="px-1.5 py-0.2 rounded bg-emerald-600 text-white font-mono text-[9px] font-bold tabular-nums">
                                      {zapNaoLidas > 99 ? "99+" : zapNaoLidas}
                                    </span>
                                  )}
                                  {st && (
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${st.cor === "amber" ? "bg-amber-500" : "bg-emerald-500"
                                        } animate-pulse`}
                                      title={st.text}
                                    />
                                  )}
                                  {idx <= 9 && (
                                    <kbd className={`text-[9px] font-mono px-0.5 rounded ${active ? "bg-slate-800 dark:bg-zinc-200 text-slate-300 dark:text-zinc-700" : "text-slate-400 dark:text-zinc-600"
                                      }`}>
                                      ^{idx}
                                    </kbd>
                                  )}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </nav>
            </div>

            {/* Rodapé da Sidebar */}
            <div
              className={`p-2 border-t border-slate-200 dark:border-zinc-800 flex ${sidebarCollapsed ? "flex-col items-center gap-1" : "items-center justify-between gap-1"
                } text-xs`}
            >
              <button
                onClick={toggleTheme}
                className={`flex items-center ${sidebarCollapsed ? "justify-center p-1.5 w-full" : "gap-1.5 px-2 py-1"
                  } rounded text-[11px] font-medium text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer transition-colors`}
                title="Alternar Modo Claro / Escuro (Alt+T)"
              >
                {dark ? <Sun className="w-3.5 h-3.5 text-amber-500" /> : <Moon className="w-3.5 h-3.5 text-slate-500" />}
                {!sidebarCollapsed && (
                  <>
                    <span>{dark ? "Claro" : "Escuro"}</span>
                    <kbd className="text-[9px] font-mono text-slate-400 dark:text-zinc-500">Alt+T</kbd>
                  </>
                )}
              </button>

              <button
                onClick={() => setAtual("about")}
                className={`flex items-center ${sidebarCollapsed ? "justify-center p-1.5 w-full" : "gap-1 px-2 py-1"
                  } rounded text-[11px] font-medium cursor-pointer transition-colors ${atual === "about"
                    ? "bg-slate-200 dark:bg-zinc-800 text-slate-900 dark:text-white"
                    : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
                  }`}
                title="Especificações do Sistema (Alt+I)"
              >
                <Info className="w-3.5 h-3.5" />
                {!sidebarCollapsed && <span>Specs</span>}
              </button>
            </div>
          </aside>

          {/* Área de Trabalho Central */}
          <main className="flex-1 overflow-y-auto bg-[#f8f9fa] dark:bg-[#09090b]">
            <Suspense
              fallback={
                <div className="h-full flex items-center justify-center font-mono text-xs text-slate-400 dark:text-zinc-500">
                  CARREGANDO MÓDULO...
                </div>
              }
            >
              {atual === "inicio" && <HomePage onAbrir={setAtual} statusMap={statusMap} driveBase={driveBase} />}
              {atual === "pastas" && <PastasDiaPage />}
              {atual === "explorer" && <ExplorerPage onNavigate={setAtual} />}
              {atual === "tiff" && <TiffProcessorPage />}
              {atual === "bolsinhas" && <BolsinhasPage />}
              {atual === "cortador" && <CortadorPage />}
              {atual === "consumo" && <ConsumoPage />}
              {atual === "shopee" && <ShopeePage />}
              {atual === "planejamento" && <PlanejamentoPage />}
              {atual === "calandragem" && <CalandragemPage />}
              {atual === "notepad" && <NotepadPage />}
              {atual === "whatsapp" && <WhatsappPage />}
              {atual === "about" && <AboutPage />}
            </Suspense>
          </main>
        </div>

        {/* Barra de Telemetria Inferior (Industrial Status Bar) */}
        <footer className="h-6.5 shrink-0 bg-white dark:bg-[#0c0c0e] border-t border-slate-200 dark:border-zinc-800/80 px-3 flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-zinc-400 z-10">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3 text-slate-400 dark:text-zinc-500" />
              <span className="text-slate-700 dark:text-zinc-300 font-semibold">{driveBase}</span>
            </span>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <span className="flex items-center gap-1">
              <span className="text-slate-400 dark:text-zinc-500">SERVIÇOS ATIVOS:</span>
              <span className={`font-semibold ${totalAtivos > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-500"}`}>
                {totalAtivos}
              </span>
            </span>
            {statusMap.notepad && (
              <>
                <span className="text-slate-300 dark:text-zinc-700">•</span>
                <span className="text-emerald-600 dark:text-emerald-400">NOTEPAD :8766</span>
              </>
            )}
            {statusMap.calandragem && (
              <>
                <span className="text-slate-300 dark:text-zinc-700">•</span>
                <span className="text-emerald-600 dark:text-emerald-400">CALANDRAGEM :8767</span>
              </>
            )}
            {statusMap.whatsapp && (
              <>
                <span className="text-slate-300 dark:text-zinc-700">•</span>
                <span className="text-emerald-600 dark:text-emerald-400">ZAP :5050</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer transition-colors"
              title="Abrir Paleta de Comandos (Ctrl+K)"
            >
              [Ctrl+K] COMANDOS
            </button>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <span>[Alt+←/→] ABAS</span>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <span>[Ctrl+B] SIDEBAR</span>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <span>[Alt+T] TEMA</span>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <button
              type="button"
              onClick={openUpdaterModal}
              className={`flex items-center gap-1 cursor-pointer transition-colors ${update
                  ? "text-amber-600 dark:text-amber-400 font-bold"
                  : "hover:text-slate-900 dark:hover:text-zinc-100"
                }`}
              title="Atualizações do Sistema (Alt+U)"
            >
              {update ? (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  <span>[UPD: v{update.version}]</span>
                </>
              ) : (
                <span>[Alt+U] UPD</span>
              )}
            </button>
            <span className="text-slate-300 dark:text-zinc-700">|</span>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="flex items-center gap-1 hover:text-slate-900 dark:hover:text-zinc-100 cursor-pointer transition-colors"
              title="Abrir Guia Completo de Atalhos (F1 ou ?)"
            >
              <Keyboard className="w-3 h-3" />
              <span>[F1] ATALHOS</span>
            </button>
          </div>
        </footer>

        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          atual={atual}
          dark={dark}
          sidebarCollapsed={sidebarCollapsed}
          onNavigate={setAtual}
          onToggleTheme={toggleTheme}
          onToggleSidebar={toggleSidebar}
          onNextTab={nextTab}
          onPrevTab={prevTab}
          onOpenHelp={() => setHelpOpen(true)}
          onOpenUpdater={openUpdaterModal}
        />
        <ShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />
        <UpdateModal busyJobs={busyJobs} />
      </div>
    </ShortcutProvider>
  );
}

export default function App() {
  return (
    <UpdaterProvider>
      <AppContent />
    </UpdaterProvider>
  );
}
