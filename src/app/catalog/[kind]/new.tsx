import { useLocalSearchParams } from 'expo-router';

import { NotFoundScreen } from '@/components/not-found-screen';
import { CatalogItemFormScreen } from '@/features/catalog/catalog-item-form-screen';
import { isCatalogKind } from '@/features/catalog/catalog-screen';

export default function NewCatalogItemRoute() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  if (!isCatalogKind(kind)) return <NotFoundScreen />;
  return <CatalogItemFormScreen kind={kind} />;
}
