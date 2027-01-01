#!/bin/sh
# Build the website on Vercel, which has neither Blood nor the Clang tools it uses.
set -eux
dnf install -y clang20 lld20
curl -fsSL https://blood-lang.org/install.sh | sh -s -- --version 0.0.26
npm install --global --prefix "$HOME/bun" bun@1.5.0
export PATH="$HOME/bun/bin:$HOME/.blood/bin:/usr/lib64/llvm20/bin:$PATH"
bun install --frozen-lockfile
bun scripts/build.ts --web
bun run site
