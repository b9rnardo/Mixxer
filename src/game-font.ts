// The game preview has its own font. Never register it with the skin digit
// generator or use it for the editor's interface.
const fonts = import.meta.glob<string>(
  "../src-tauri/preview-assets/Aller.ttf",
  {
    import: "default",
    query: "?url",
    eager: true,
  },
);
export const gameFont = '"Mixxer Aller", Aller, Lato, sans-serif';
export let suppliedFont = false;
async function loadGameFont() {
  const url = Object.values(fonts)[0];
  if (!url || typeof FontFace === "undefined" || !document.fonts) return;
  try {
    const face = new FontFace("Mixxer Aller", 'url("' + url + '")');
    document.fonts.add(await face.load());
    suppliedFont = true;
  } catch (error) {
    console.warn("Preview font unavailable", error);
  }
}
export const fontReady = loadGameFont();
