# Live2D Import Guide

## Current State
- The app auto-detects any Live2D Cubism model folder placed under `models/live2d/`.
- A valid folder needs a `*.model3.json` file plus its referenced runtime files (`.moc3`, textures, motions, expressions, etc.).
- The frontend now surfaces whether an installed rig appears to support lip sync, how many expressions it has, and what motion groups it exposes.

## Where To Put Models
- Drop each rig into its own folder under `models/live2d/`.
- If you have a loose exported rig, drop it under `models/live2d/_incoming/` and run:

  ```powershell
  python scripts/import_live2d_drop.py
  ```

  The script finds `*.model3.json`, moves referenced textures, motions, expressions, and sidecar Cubism files into a dedicated rig folder, and leaves the app's normal auto-detection path intact.
- Example:

```text
models/
  live2d/
    haru/
      Haru.model3.json
      Haru.moc3
      Haru.2048/
      motions/
      expressions/
```

- The app scans `models/live2d/*` and one nested level for `*.model3.json`.

## Lip Sync Requirements
- Best case: the model's `model3.json` contains a `LipSync` group with `ParamMouthOpenY`.
- Good fallback: the model exposes `ParamMouthOpenY` in its `.cdi3.json` display info.
- This app already auto-patches an empty `LipSync` group to `ParamMouthOpenY` when the parameter exists.
- If a rig has no mouth-open parameter at all, real lip sync is not possible without editing the rig in Cubism.

## What Live2D Is Good At
- Presence
- Eye/mouth/head motion
- Facial expression switching
- Talking-avatar feel

## What Live2D Is Bad At For This Product
- Frequent clothing swaps
- Large wardrobe libraries
- Sexy/adult visual iteration at speed

Every meaningful clothing variant usually needs either:
- a separate rig, or
- real Cubism editing and re-export.

That is why Lilly should stay hybrid:
- Live2D for the "alive on screen" presence
- paper-doll / portrait assets for outfits, looks, and adult visual variation

## Licensing Warning
- Official Live2D sample models are fine for testing and learning.
- They are a bad long-term base for an adult-oriented product.
- Live2D's sample-data terms explicitly warn against erotic / adult usage for official sample characters.

So the practical path is:
1. Use official sample rigs like Haru or Mao for internal prototyping only.
2. For shipping or serious adult use, use a model you own the rights to:
   - commissioned custom rig
   - marketplace purchase with explicit commercial rights
   - your own art + rigging pipeline

## Recommended Sources
- Official Live2D sample data and Cubism sample repos for technical testing only
- nizima / commercial marketplaces for purchasable rigs, after reading each model's license
- commissioned artists/riggers if you want a real Lilly identity that can survive productization

## Recommended Product Direction
- Short term:
  - keep Haru and any other safe sample rigs for animation testing
  - improve portrait / outfit system for wardrobe
  - import more rigs only when they add animation variety
- Medium term:
  - buy or commission one Lilly-specific Live2D rig with clear rights
  - keep the wardrobe engine separate from the rig

## Fast Checklist For New Rigs
- Has `*.model3.json`
- Has `.moc3`
- Has textures
- Has expressions
- Has motions
- Has `ParamMouthOpenY` or a valid `LipSync` group
- License allows your intended use
