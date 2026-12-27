import { redirect } from "next/navigation";

export default function ShippingPage() {
  redirect("/settings#shipping");
}
