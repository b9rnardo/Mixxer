// The game preview has its own font. Never register it with the skin digit
// generator or use it for the editor's interface.
const fonts = import.meta.glob<string>(
  [
    "../src-tauri/preview-assets/Aller.ttf",
    "../src-tauri/preview-assets/Aller_Bd.ttf",
    "../src-tauri/preview-assets/Aller_Lt.ttf",
  ],
  {
    import: "default",
    query: "?url",
    eager: true,
  },
);
export const gameFont = '"Mixxer Aller", Aller, Lato, sans-serif';
export let suppliedFont = false;
async function loadGameFont(file: string, family: string, weight = "400") {
  const url = fonts[`../src-tauri/preview-assets/${file}.ttf`];
  if (!url || typeof FontFace === "undefined" || !document.fonts) return;
  try {
    const face = new FontFace(family, 'url("' + url + '")', { weight });
    document.fonts.add(await face.load());
    if (file === "Aller") suppliedFont = true;
  } catch (error) {
    console.warn("Preview font unavailable", error);
  }
}
export const fontReady = loadGameFont("Aller", "Mixxer Aller");
// Keep the optional menu faces out of the gameplay canvas font stack.
void loadGameFont("Aller_Bd", "Mixxer Menu Bold", "700");
void loadGameFont("Aller_Lt", "Mixxer Menu Light", "300");
