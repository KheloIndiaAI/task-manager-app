import { enhanceImage, type Pixels } from "./enhance-image";

self.addEventListener("message", (event: MessageEvent<Pixels>) => {
  const result = enhanceImage(event.data);
  self.postMessage(result, { transfer: [result.data.buffer] });
});
