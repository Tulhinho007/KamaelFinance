"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { ShieldCheck, Loader2, RefreshCw } from "lucide-react";
import { issueSecurityChallengeAction } from "@/lib/auth-actions";
import type { PowSolution } from "@/lib/pow-challenge";

// Constantes padrão FIPS 180-4 SHA-256 (funciona em HTTPS, HTTP local e qualquer celular)
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const textEncoder = new TextEncoder();
const W = new Uint32Array(64);

/**
 * Calcula o primeiro bloco (32 bits mais significativos) do SHA-256 de uma string UTF-8.
 * Suficiente para verificar até 24 bits zero iniciais em tempo ultrarrápido.
 */
function sha256FirstWord(input: string): number {
  const bytes = textEncoder.encode(input);
  const len = bytes.length;
  const bitLen = len * 8;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[len] = 0x80;

  const view = new DataView(buf.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      W[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        ((W[i - 15] >>> 7) | (W[i - 15] << 25)) ^
        ((W[i - 15] >>> 18) | (W[i - 15] << 14)) ^
        (W[i - 15] >>> 3);
      const s1 =
        ((W[i - 2] >>> 17) | (W[i - 2] << 15)) ^
        ((W[i - 2] >>> 19) | (W[i - 2] << 13)) ^
        (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return h0;
}

interface NativeBotShieldProps {
  onSolved: (solution: PowSolution | null) => void;
  resetKey?: number;
}

/**
 * Escudo anti-bot 100% nativo (Proof-of-Work SHA-256 invisível).
 * Sem Cloudflare, sem chaves externas e sem cliques extras para o usuário.
 */
export function NativeBotShield({ onSolved, resetKey = 0 }: NativeBotShieldProps) {
  const [status, setStatus] = useState<"solving" | "verified" | "error">("solving");
  const onSolvedRef = useRef(onSolved);
  const runIdRef = useRef(0);

  useEffect(() => {
    onSolvedRef.current = onSolved;
  }, [onSolved]);

  const runChallenge = useCallback(async () => {
    const currentRun = ++runIdRef.current;
    setStatus("solving");
    onSolvedRef.current(null);

    try {
      const challenge = await issueSecurityChallengeAction();
      if (runIdRef.current !== currentRun) return;

      const shift = 32 - challenge.difficulty;
      let nonce = 0;

      // Resolve em pequenos lotes de 400 hashes para nunca travar a interface
      const step = () => {
        if (runIdRef.current !== currentRun) return;
        const limit = nonce + 400;
        while (nonce < limit) {
          const firstWord = sha256FirstWord(`${challenge.salt}:${nonce}`);
          if (firstWord >>> shift === 0) {
            setStatus("verified");
            onSolvedRef.current({ ...challenge, nonce });
            return;
          }
          nonce++;
        }

        if (nonce > 2_000_000) {
          setStatus("error");
          return;
        }
        setTimeout(step, 0);
      };

      setTimeout(step, 0);
    } catch {
      if (runIdRef.current === currentRun) {
        setStatus("error");
        onSolvedRef.current(null);
      }
    }
  }, []);

  useEffect(() => {
    runChallenge();
    return () => {
      runIdRef.current++;
    };
  }, [runChallenge, resetKey]);

  return (
    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50/80 dark:bg-zinc-950/60 border border-slate-200/80 dark:border-white/[0.07] text-[11px]">
      {status === "solving" && (
        <div className="flex items-center gap-2 text-slate-500 dark:text-zinc-400">
          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>Verificando proteção anti-bot...</span>
        </div>
      )}

      {status === "verified" && (
        <div className="flex items-center gap-2 text-slate-600 dark:text-zinc-300">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Proteção anti-bot ativa</span>
        </div>
      )}

      {status === "error" && (
        <div className="flex items-center justify-between w-full gap-2">
          <span className="text-amber-600 dark:text-amber-400">Falha ao verificar navegador</span>
          <button
            type="button"
            onClick={runChallenge}
            className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-zinc-200 hover:underline cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Tentar novamente</span>
          </button>
        </div>
      )}

      {status !== "error" && (
        <span className="text-[10px] text-slate-400 dark:text-zinc-500 font-medium">
          Nativa
        </span>
      )}
    </div>
  );
}
