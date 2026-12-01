import React from "react";
import { Composition, Folder } from "remotion";
import { GuideVideo, calculateMetadata } from "./GuideVideo";

// One composition per user-guide video (docs/guide.md, section 15). Each plays a recording made by
// record/record.mjs from the script of the same id in record/scripts/; its length comes from that recording.
export const RemotionRoot: React.FC = () => {
  return (
    <Folder name="User-guide">
      <Composition
        id="v01-tour"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v01-tour", number: 1 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v02-first-borehole"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v02-first-borehole", number: 2 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v03-soil"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v03-soil", number: 3 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v04-samples"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v04-samples", number: 4 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v05-water"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v05-water", number: 5 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v07-printing"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v07-printing", number: 7 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v13-section"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v13-section", number: 13 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v14-model"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v14-model", number: 14 }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id="v15-outputs"
        component={GuideVideo}
        durationInFrames={300}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{ id: "v15-outputs", number: 15 }}
        calculateMetadata={calculateMetadata}
      />
    </Folder>
  );
};
