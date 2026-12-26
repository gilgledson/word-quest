#!/usr/bin/env python3
"""Monta o vídeo "Como jogar" com a Lia sobre a partida gravada.

Uso: python3 scripts/montar-video-tutorial.py <lang> <pasta-lia> <pasta-gravacao> <saida.mp4>

<pasta-lia>: 01.mp4 … 10.mp4 (falas do Google Flow, 720×1280, 8 s) e leg-<lang>/legenda-N.png
  (scripts/legendas-tutorial.mjs).
<pasta-gravacao>/<lang>: partida.mp4 e eventos.json (scripts/gravar-tutorial.mjs).

Falas 1 e 10: Lia em tela cheia. Falas 2 a 9: a partida (sem a barra do topo) no centro, com o fundo
desfocado dela, a Lia num círculo no alto e a legenda ao lado.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

lang, lia_dir, rec_dir, out = sys.argv[1:5]
lia = Path(lia_dir)
rec = Path(rec_dir) / lang
legs = lia / f"leg-{lang}"
ev = {e["name"]: e["t"] for e in json.loads((rec / "eventos.json").read_text())["events"]}

# Janelas da partida para as falas 2 a 6 (segundos da gravação). Quem não couber em 8 s congela no fim.
rival_from = ev.get("passar", ev["confirmar"] + 3.0) + 0.5
cuts = {
    2: (0.0, 8.0),
    3: (ev["pista-tutorial"] - 0.2, ev["pista-tutorial"] + 7.8),
    4: (ev["confirmar"] - 0.6, min(ev["confirmar"] + 7.4, rival_from - 0.55)),
    5: (rival_from, rival_from + 8.0),
    # Sua vez de novo: o banco não forma a palavra, só as letras que encaixam vão para as casas.
    6: (ev["sua-vez"] + 0.2, ev["sua-vez"] + 8.2),
    # Sei a palavra, mas não tenho todas as letras: a pista acesa e depois o banco.
    7: (ev["sei-a-palavra"] - 0.3, ev["sei-a-palavra"] + 7.7),
    # Jogo só as letras que tenho, em duas palavras, e confirmo.
    8: (ev["joga-as-que-tem"] - 0.2, ev["confirma-incompleta"] + 0.75),
    # O rival fecha a palavra e leva tudo (+5); depois as casas 2×/3×.
    9: (ev["confirma-incompleta"] + 0.75, ev["fim"] + 1.4),
}
LAST = 10
DUR = 8.0
W, H = 720, 1280
TOP = 250  # faixa da Lia e da legenda
FACE = 210


def run(args):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", *args], check=True)


tmp = Path(tempfile.mkdtemp())
parts = []
for n in range(1, LAST + 1):
    clip = lia / f"{n:02d}.mp4"
    leg = legs / f"legenda-{n}.png"
    part = tmp / f"p{n}.mp4"
    common_out = [
        "-map", "[v]", "-map", "0:a", "-t", str(DUR),
        "-c:v", "libx264", "-preset", "medium", "-crf", "22", "-pix_fmt", "yuv420p", "-r", "30",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        str(part),
    ]
    if n in (1, LAST):
        # Lia em tela cheia, legenda centralizada embaixo.
        fc = (
            f"[0:v]scale={W}:{H},setsar=1,fps=30[l];"
            f"[l][1:v]overlay=x=(W-w)/2:y=H-h-90[v]"
        )
        run(["-i", str(clip), "-i", str(leg), "-filter_complex", fc, *common_out])
    else:
        a, b = cuts[n]
        game = (
            f"[2:v]trim=start={a:.3f}:end={b:.3f},setpts=PTS-STARTPTS,fps=30,"
            f"crop=720:1460:0:100,tpad=stop_mode=clone:stop_duration={DUR},trim=duration={DUR},"
            f"split[g1][g2];"
        )
        bg = f"[g1]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=24:2,eq=brightness=-0.12[bg];"
        fg = f"[g2]scale=-2:{H - TOP - 10},setsar=1[fg];"
        # Rosto da Lia num círculo (recorte do quadro dela, alfa por distância ao centro).
        r = FACE // 2
        face = (
            f"[0:v]crop=520:520:100:120,scale={FACE}:{FACE},format=rgba,"
            f"geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-{r},Y-{r}),{r - 2}),255,0)'[face];"
        )
        ring = f"color=c=white:s={FACE + 10}x{FACE + 10},format=rgba,geq=r=255:g=210:b=63:a='if(lte(hypot(X-{r + 5},Y-{r + 5}),{r + 5}),255,0)'[ring];"
        comp = (
            f"[bg][fg]overlay=x=(W-w)/2:y={TOP}[c1];"
            f"[c1][ring]overlay=x=14:y=14[c2];"
            f"[c2][face]overlay=x=19:y=19[c3];"
            f"[c3][1:v]overlay=x={FACE + 34}:y=max(14\\,({TOP}-h)/2)[v]"
        )
        fc = game + bg + fg + face + ring + comp
        run(["-i", str(clip), "-i", str(leg), "-i", str(rec / "partida.mp4"), "-filter_complex", fc, *common_out])
    parts.append(part)

lst = tmp / "lista.txt"
lst.write_text("".join(f"file '{p}'\n" for p in parts))
run(["-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", "-movflags", "+faststart", out])
print(out)
