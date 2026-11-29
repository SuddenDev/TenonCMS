import { Image as CmsImage, Richtext } from "tenoncms/react";
import type { BlockProps } from "./types";

export function Image({ block, edit }: BlockProps<"image">) {
  return (
    <figure className="wrap figure">
      <CmsImage
        image={block.image}
        sizes="(min-width: 1200px) 1120px, 100vw"
        data-cms={edit("image")}
      />
      {block.caption && (
        <Richtext as="figcaption" content={block.caption} data-cms={edit("caption")} />
      )}
    </figure>
  );
}
