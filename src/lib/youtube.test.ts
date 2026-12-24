import { describe, expect, it } from "vitest";
import { extractYouTubeId } from "@/lib/youtube";

describe("extractYouTubeId", () => {
  it("parses standard watch URLs and strips extra query params", () => {
    expect(
      extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123&t=42s")
    ).toBe("dQw4w9WgXcQ");
  });

  it("parses youtu.be short links", () => {
    expect(extractYouTubeId("https://youtu.be/LXb3EKWsInQ?si=abc123")).toBe(
      "LXb3EKWsInQ"
    );
  });

  it("parses YouTube Music URLs", () => {
    expect(
      extractYouTubeId("https://music.youtube.com/watch?v=dQw4w9WgXcQ&feature=share")
    ).toBe("dQw4w9WgXcQ");
  });

  it("parses YouTube Shorts URLs", () => {
    expect(extractYouTubeId("https://www.youtube.com/shorts/LXb3EKWsInQ")).toBe(
      "LXb3EKWsInQ"
    );
  });

  it("parses embed and live URLs", () => {
    expect(extractYouTubeId("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(extractYouTubeId("https://youtube.com/live/LXb3EKWsInQ")).toBe(
      "LXb3EKWsInQ"
    );
  });

  it("accepts a raw 11-character video ID", () => {
    expect(extractYouTubeId("  dQw4w9WgXcQ  ")).toBe("dQw4w9WgXcQ");
  });

  it("parses URLs without https:// scheme", () => {
    expect(extractYouTubeId("youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  });

  it("rejects non-YouTube URLs and garbage input", () => {
    expect(extractYouTubeId("")).toBeNull();
    expect(extractYouTubeId("https://vimeo.com/123456789")).toBeNull();
    expect(extractYouTubeId("https://youtube.com/watch?v=short")).toBeNull();
    expect(extractYouTubeId("not a url at all")).toBeNull();
  });
});

