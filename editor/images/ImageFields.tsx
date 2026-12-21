import { patchImage, type ImageData, type ImageSlot } from '../../core';
import { TextField } from '../forms/TextField';
import { store } from '../store/use-store';
import { replaceImage } from './actions';
import { hintKey, useImageContext } from './context';
import { DropTarget, PickButton } from './Drop';

const edit = store.edit;

interface Props {
  blockId: string;
  slot: ImageSlot;
  image: ImageData;
  /** Prefix of the field ids: `b-b_3`, `b-b_3-before`, `b-b_3-0`. The alt field is `<idBase>-alt`. */
  idBase: string;
  /** "Before", "Image 2": names the picture when a block holds more than one. */
  name?: string;
  captionHelp?: string;
}

/**
 * One picture of an image block: the picture itself (drop a file on it, or
 * choose one, to replace it), the notes about its quality, alt text and a caption.
 */
export function ImageFields({ blockId, slot, image, idBase, name, captionHelp }: Props) {
  const { urls, hints } = useImageContext();
  const url = urls.get(image.src) ?? (/^https?:\/\//.test(image.src) ? image.src : undefined);
  const notes = hints.get(hintKey(blockId, slot)) ?? [];
  const set = (patch: Partial<ImageData>) => edit((d) => patchImage(d, blockId, slot, patch));
  const slotName = slot.kind === 'gallery' ? `gallery-${slot.index}` : slot.kind;
  const subject = name ? `the ${name.toLowerCase()} image` : 'the image';

  return (
    <div className="imgfield" data-image-block={blockId} data-image-slot={slotName}>
      <DropTarget className="imgfield__drop" onFiles={(files) => void replaceImage(blockId, slot, files)}>
        {url ? (
          <img className="imgfield__thumb" src={url} alt="" width={image.width} height={image.height} />
        ) : (
          <p className="imgfield__missing">
            This image is not stored in this browser ({image.src}). Choose the file again to replace it.
          </p>
        )}
      </DropTarget>
      <p className="imgfield__meta">
        <span className="muted">
          {image.width} × {image.height} px
        </span>
        <PickButton label={`Replace ${subject}`} onFiles={(files) => void replaceImage(blockId, slot, files)}>
          Replace image
        </PickButton>
      </p>
      {notes.map((n) => (
        <p key={n} className="imgfield__hint">
          {n}
        </p>
      ))}
      <TextField
        id={`${idBase}-alt`}
        label={name ? `Alt text, ${name.toLowerCase()}` : 'Alt text'}
        help="What the image shows and why it matters, for people who cannot see it."
        rows={2}
        plain
        value={image.alt}
        onChange={(v) => set({ alt: v })}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={image.decorative === true}
          onChange={(e) => set({ decorative: e.target.checked ? true : undefined })}
        />
        This image is only decoration (no alt text needed)
      </label>
      <TextField
        id={`${idBase}-caption`}
        label={name ? `Caption, ${name.toLowerCase()}` : 'Caption'}
        help={captionHelp ?? 'Tell the reader what to look at.'}
        value={image.caption}
        onChange={(v) => set({ caption: v })}
      />
    </div>
  );
}
