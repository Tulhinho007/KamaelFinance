"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { AlertCircle, CheckCircle2, AlertTriangle, Info, HelpCircle, X } from "lucide-react";

export type DialogType = "alert" | "confirm" | "prompt";
export type DialogVariant = "info" | "success" | "warning" | "error" | "danger";

export interface DialogOptions {
  title?: string;
  message: string;
  variant?: DialogVariant;
  confirmText?: string;
  cancelText?: string;
  defaultValue?: string;
  placeholder?: string;
}

interface DialogState extends DialogOptions {
  type: DialogType;
  resolve: (value: any) => void;
}

interface ModalContextType {
  showAlert: (message: string, options?: Omit<DialogOptions, "message">) => Promise<void>;
  showConfirm: (message: string, options?: Omit<DialogOptions, "message">) => Promise<boolean>;
  showPrompt: (message: string, options?: Omit<DialogOptions, "message">) => Promise<string | null>;
}

const ModalContext = createContext<ModalContextType | undefined>(undefined);

export function CustomDialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [promptValue, setPromptValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const showAlert = useCallback(
    (message: string, options?: Omit<DialogOptions, "message">): Promise<void> => {
      return new Promise((resolve) => {
        setDialog({
          type: "alert",
          message,
          title: options?.title || "Aviso",
          variant: options?.variant || "info",
          confirmText: options?.confirmText || "OK",
          resolve,
        });
      });
    },
    []
  );

  const showConfirm = useCallback(
    (message: string, options?: Omit<DialogOptions, "message">): Promise<boolean> => {
      return new Promise((resolve) => {
        setDialog({
          type: "confirm",
          message,
          title: options?.title || "Confirmar Ação",
          variant: options?.variant || "warning",
          confirmText: options?.confirmText || "Confirmar",
          cancelText: options?.cancelText || "Cancelar",
          resolve,
        });
      });
    },
    []
  );

  const showPrompt = useCallback(
    (message: string, options?: Omit<DialogOptions, "message">): Promise<string | null> => {
      return new Promise((resolve) => {
        const initVal = options?.defaultValue || "";
        setPromptValue(initVal);
        setDialog({
          type: "prompt",
          message,
          title: options?.title || "Informe o Valor",
          variant: options?.variant || "info",
          confirmText: options?.confirmText || "OK",
          cancelText: options?.cancelText || "Cancelar",
          defaultValue: initVal,
          placeholder: options?.placeholder || "",
          resolve,
        });
      });
    },
    []
  );

  const handleClose = useCallback(
    (result: any) => {
      if (dialog) {
        dialog.resolve(result);
        setDialog(null);
        setPromptValue("");
      }
    },
    [dialog]
  );

  // Manipular tecla ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dialog) {
        if (dialog.type === "confirm") handleClose(false);
        else if (dialog.type === "prompt") handleClose(null);
        else handleClose(undefined);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [dialog, handleClose]);

  // Foco automático no prompt input quando aberto
  useEffect(() => {
    if (dialog?.type === "prompt" && inputRef.current) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [dialog]);

  // Submeter prompt com ENTER
  const handlePromptKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleClose(promptValue);
    }
  };

  const getVariantStyles = (variant: DialogVariant = "info") => {
    switch (variant) {
      case "success":
        return {
          dotClass: "bg-emerald-500",
          btnClass:
            "bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950",
        };
      case "error":
      case "danger":
        return {
          dotClass: "bg-rose-500",
          btnClass: "bg-rose-600 hover:bg-rose-700 text-white",
        };
      case "warning":
        return {
          dotClass: "bg-amber-500",
          btnClass:
            "bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950",
        };
      case "info":
      default:
        return {
          dotClass: "bg-blue-500",
          btnClass:
            "bg-zinc-900 hover:bg-zinc-800 text-white dark:bg-zinc-50 dark:hover:bg-zinc-200 dark:text-zinc-950",
        };
    }
  };

  return (
    <ModalContext.Provider value={{ showAlert, showConfirm, showPrompt }}>
      {children}

      {dialog && (
        <div
          className="fixed inset-0 z-[9999] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              if (dialog.type === "confirm") handleClose(false);
              else if (dialog.type === "prompt") handleClose(null);
              else handleClose(undefined);
            }
          }}
        >
          <div
            className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/[0.1] rounded-t-2xl sm:rounded-xl pb-[env(safe-area-inset-bottom)] sm:pb-0 shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto flex flex-col animate-in slide-in-from-bottom sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-150"
            role="dialog"
            aria-modal="true"
          >
            {/* Puxador decorativo para celular */}
            <div className="w-10 h-1 bg-slate-200 dark:bg-zinc-700 rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
            {/* Header */}
            <div className="px-5 pt-5 pb-3 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-white/[0.06]">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    getVariantStyles(dialog.variant).dotClass
                  }`}
                />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100 leading-tight">
                  {dialog.title}
                </h3>
              </div>

              <button
                onClick={() => {
                  if (dialog.type === "confirm") handleClose(false);
                  else if (dialog.type === "prompt") handleClose(null);
                  else handleClose(undefined);
                }}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mensagem e Corpo */}
            <div className="p-5 space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-300 leading-relaxed">
                {dialog.message}
              </p>

              {dialog.type === "prompt" && (
                <div>
                  <input
                    ref={inputRef}
                    type="text"
                    value={promptValue}
                    onChange={(e) => setPromptValue(e.target.value)}
                    onKeyDown={handlePromptKeyDown}
                    placeholder={dialog.placeholder}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/[0.1] rounded-md text-slate-900 dark:text-zinc-100 text-xs sm:text-sm focus:outline-none focus:border-slate-400 dark:focus:border-zinc-500 transition-colors placeholder:text-slate-400"
                  />
                </div>
              )}

              {/* Botões de Ação */}
              <div className="flex items-center justify-end gap-2 pt-1">
                {(dialog.type === "confirm" || dialog.type === "prompt") && (
                  <button
                    onClick={() =>
                      handleClose(dialog.type === "confirm" ? false : null)
                    }
                    className="px-3.5 py-2 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-medium transition-colors cursor-pointer"
                  >
                    {dialog.cancelText || "Cancelar"}
                  </button>
                )}

                <button
                  onClick={() =>
                    handleClose(
                      dialog.type === "prompt"
                        ? promptValue
                        : dialog.type === "confirm"
                        ? true
                        : undefined
                    )
                  }
                  className={`px-4 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    getVariantStyles(dialog.variant).btnClass
                  }`}
                >
                  {dialog.confirmText || "OK"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </ModalContext.Provider>
  );
}

export function useModal() {
  const context = useContext(ModalContext);
  if (!context) {
    throw new Error("useModal deve ser usado dentro de um CustomDialogProvider");
  }
  return context;
}
