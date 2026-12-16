import { Navigate, useSearchParams } from "react-router";
import { COLLECTION_TYPES, typePath } from "../contentTypes";
import { useLocales } from "../locales";

/** /content-manager opens the first collection type, as Strapi does. */
export function ContentManagerHome() {
  const [params] = useSearchParams();
  const { defaultCode } = useLocales();
  const first = COLLECTION_TYPES[0]!;
  return <Navigate to={typePath(first, params.get("locale") ?? defaultCode)} replace />;
}
