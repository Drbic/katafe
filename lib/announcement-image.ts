/** Adresa obrázku oznámení; verze v adrese zajistí, že se po výměně obrázku nenačte starý z mezipaměti. */
export const announcementImageUrl = (id: string, updatedAt: Date | string) => `/oznameni-obrazek/${id}?v=${new Date(updatedAt).getTime()}`;
