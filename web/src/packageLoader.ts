import JSZip from "jszip";
import { parseSmText } from "./simfile";
import type { LoadedPackage, Simfile } from "./types";

const AUDIO_EXTENSIONS = [".ogg", ".mp3", ".wav", ".m4a"];

export async function loadPackageFile(file: File): Promise<LoadedPackage> {
  if (file.name.toLowerCase().endsWith(".zip")) {
    return loadZipPackage(file);
  }

  const text = await file.text();
  return {
    simfile: parseSmText(text),
    smText: text,
    smFileName: file.name,
    packageName: file.name,
    dispose: () => undefined,
  };
}

async function loadZipPackage(file: File): Promise<LoadedPackage> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  const smEntry = entries.find((entry) => entry.name.toLowerCase().endsWith(".sm"));
  if (!smEntry) {
    throw new Error("No .sm file found in package.");
  }

  const smText = await smEntry.async("string");
  const simfile = parseSmText(smText);
  const audioEntry = resolveAudioEntry(entries, smEntry.name, simfile);
  const audioUrl = audioEntry ? URL.createObjectURL(await audioEntry.async("blob")) : undefined;

  return {
    simfile,
    smText,
    smFileName: basename(smEntry.name),
    smZipEntry: smEntry.name,
    audioUrl,
    packageName: file.name,
    dispose: () => {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
    },
  };
}

function resolveAudioEntry(entries: JSZip.JSZipObject[], smPath: string, simfile: Simfile) {
  const music = simfile.tags.MUSIC?.trim();
  const smFolder = smPath.includes("/") ? smPath.slice(0, smPath.lastIndexOf("/") + 1) : "";
  if (music) {
    const expectedPath = normalizePath(`${smFolder}${music}`);
    const expectedBase = basename(music).toLowerCase();
    const exact = entries.find((entry) => normalizePath(entry.name).toLowerCase() === expectedPath.toLowerCase());
    if (exact) {
      return exact;
    }
    const basenameMatch = entries.find((entry) => basename(entry.name).toLowerCase() === expectedBase);
    if (basenameMatch) {
      return basenameMatch;
    }
  }

  return entries.find((entry) => AUDIO_EXTENSIONS.some((ext) => entry.name.toLowerCase().endsWith(ext)));
}

function normalizePath(path: string): string {
  return path.replaceAll("\\", "/").replaceAll(/\/+/g, "/");
}

function basename(path: string): string {
  return normalizePath(path).split("/").pop() ?? path;
}
