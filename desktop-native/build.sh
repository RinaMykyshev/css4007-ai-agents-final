#!/usr/bin/env bash
# Reproduce the x64 Windows PE using a Linux x64 GNU toolchain and Python/Pillow.
set -eu
cd "$(dirname "$0")"
as --64 stub.s -o stub.elf.o
objcopy -O pe-x86-64 stub.elf.o stub.o
ld -mi386pep --shared --entry 0 --exclude-all-symbols --out-implib libkernel32.a -o stub-kernel.dll stub.o kernel32.def
ld -mi386pep --shared --entry 0 --exclude-all-symbols --out-implib libuser32.a -o stub-user.dll stub.o user32.def
gcc -c launcher.c -o launcher.elf.o -O2 -mabi=ms -fshort-wchar -ffreestanding -fno-builtin -fno-stack-protector -fno-asynchronous-unwind-tables -fno-ident -fPIE -mno-red-zone
python elf2coff.py launcher.elf.o launcher.o
python make_icon.py
ld -mi386pep --subsystem windows --entry entry --image-base 0x140000000 --dynamicbase --nxcompat -o ../StudyPilot.exe launcher.o icon.o -L. -lkernel32 -luser32
gcc verify_launcher.c -o verify_launcher -O2
./verify_launcher ../StudyPilot.exe
cp icon.png ../web/icon.png
