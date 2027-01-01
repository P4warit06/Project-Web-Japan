// Pure, and shared with the demo.
import type { WishDTO } from "./types";

/** Do both of them want to go there? */
export const isShared = ({ hearts }: Pick<WishDTO, "hearts">): boolean => hearts.length > 1;

/** What both want stands on top. Apart from that the order stays as it is. */
export const sharedFirst = <T extends Pick<WishDTO, "hearts">>(wishes: T[]): T[] => [
  ...wishes.filter(isShared),
  ...wishes.filter((wish) => !isShared(wish)),
];
