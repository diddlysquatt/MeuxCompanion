import re

p = "frontend/src/App.tsx"
s = open(p, encoding="utf-8").read()

DECL = "  const requestPirateImageRef = useRef<((text: string, opts?: Partial<PirateImageRequestPayload>) => Promise<boolean | void>) | null>(null);\n"

# 1) Remove ALL existing declaration lines (dedupe / reset placement).
lines = s.splitlines(keepends=True)
lines = [l for l in lines if "const requestPirateImageRef = useRef" not in l]
s = "".join(lines)

# 2) Insert exactly one declaration immediately before requestPirateImageFromChat.
anchor = "  const requestPirateImageFromChat = useCallback(\n"
idx = s.find(anchor)
assert idx != -1, "anchor not found"
s = s[:idx] + DECL + "\n" + s[idx:]

open(p, "w", encoding="utf-8").write(s)
print("OK: declarations now =", s.count("const requestPirateImageRef = useRef"))
print("assignment present =", "requestPirateImageRef.current = requestPirateImageFromChat" in s)
print("handleSend uses ref =", s.count("requestPirateImageRef.current?."))
