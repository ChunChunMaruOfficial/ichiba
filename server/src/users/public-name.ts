export const SPECIALIZATIONS = ['ORIGINALS', 'VINTAGE', 'SECOND_HAND', 'RESALE', 'MIXED'] as const;

export const identitySelect = {
  displayName: true, brandName: true, brandVerifiedAt: true,
  catalogApprovedAt: true, shopDisplayName: true, shopSpecialization: true,
} as const;

type Identity = Partial<Record<keyof typeof identitySelect, string | Date | null>>;
export function publicIdentity(user: Identity) {
  const isShop = !user.brandVerifiedAt && !!user.catalogApprovedAt;
  const name = user.brandVerifiedAt ? user.brandName : isShop ? user.shopDisplayName : user.displayName;
  return {
    displayName: typeof name === 'string' ? name : null,
    isShop,
    shopSpecialization: isShop && typeof user.shopSpecialization === 'string' ? user.shopSpecialization : null,
  };
}
