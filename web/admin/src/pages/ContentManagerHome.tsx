import { Navigate, useSearchParams } from "react-router";
import { COLLECTION_TYPES, typePath } from "../contentTypes";

/** /content-manager opens the first collection type, as Strapi does. */
export function ContentManagerHome() {
  const [params] = useSearchParams();
  const first = COLLECTION_TYPES[0]!;
  return <Navigate to={typePath(first, params.get("locale") ?? "en")} replace />;
}
