import sharp from "sharp";
import type {
  Config,
  InstanceServices,
  PipelineData,
} from "@picloom/plugin-sdk";
import {
  createTestPipelineData,
  createTestServices,
} from "@picloom/plugin-sdk/testing";

export function services<S extends Config>(
  secrets: S,
  packageRoot?: string,
): InstanceServices<S> {
  return createTestServices({ secrets, packageRoot });
}

export const image = () =>
  sharp({
    create: {
      width: 40,
      height: 20,
      channels: 4,
      background: { r: 20, g: 100, b: 180, alpha: 0.5 },
    },
  })
    .png()
    .toBuffer();

export function pipelineData(): PipelineData {
  return createTestPipelineData();
}
