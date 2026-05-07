import { describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { loadPackageFile } from "../src/packageLoader";
import { singleCharts } from "../src/simfile";

const createObjectURL = vi.fn(() => "blob:test-audio");
const revokeObjectURL = vi.fn();
vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL });

describe("package loader", () => {
  it("loads a zip package and resolves #MUSIC by same folder basename", async () => {
    const zip = new JSZip();
    zip.file(
      "SAKURA/SAKURA.sm",
      `#TITLE:桜;
#MUSIC:SAKURA.ogg;
#BPMS:0.000=300.000;
#NOTES:
     dance-single:
     :
     Hard:
     13:
     0.0,0.0,0.0,0.0,0.0:
1000
;`,
    );
    zip.file("SAKURA/SAKURA.ogg", "audio");
    const blob = await zip.generateAsync({ type: "blob" });
    const loaded = await loadPackageFile(new File([blob], "SAKURA.zip"));

    expect(loaded.simfile.tags.TITLE).toBe("桜");
    expect(loaded.smText).toContain("#TITLE:桜;");
    expect(loaded.smFileName).toBe("SAKURA.sm");
    expect(loaded.smZipEntry).toBe("SAKURA/SAKURA.sm");
    expect(loaded.audioUrl).toBe("blob:test-audio");
    expect(singleCharts(loaded.simfile).map((chart) => chart.difficulty)).toEqual(["Hard"]);

    loaded.dispose();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-audio");
  });
});
