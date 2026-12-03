import { Arimo, Caladea, Carlito, Tinos } from "next/font/google";

// The same free stand-ins the PDF uses for Calibri, Arial, Times New Roman and Cambria, so that text
// wraps alike in both. A browser only downloads the ones a sheet really uses.
const carlito = Carlito({ weight: ["400", "700"], style: ["normal", "italic"], subsets: ["latin"], preload: false, variable: "--sheet-calibri" });
const arimo = Arimo({ weight: ["400", "700"], style: ["normal", "italic"], subsets: ["latin"], preload: false, variable: "--sheet-arial" });
const tinos = Tinos({ weight: ["400", "700"], style: ["normal", "italic"], subsets: ["latin"], preload: false, variable: "--sheet-times-new-roman" });
const caladea = Caladea({ weight: ["400", "700"], style: ["normal", "italic"], subsets: ["latin"], preload: false, variable: "--sheet-cambria" });

export const sheetFonts = [carlito, arimo, tinos, caladea].map((font) => font.variable).join(" ");
