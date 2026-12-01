import { redirect } from "next/navigation";

/** As cortesias passaram para a aba Cupons e cortesias; o link antigo continua funcionando. */
export default function AccessPage() {
  redirect("/admin/cupons#cortesias");
}
