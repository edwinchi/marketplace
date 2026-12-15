import { PolicyPage, policyMetadata } from "@/components/policy-page";

export const generateMetadata = () => policyMetadata("cookies");

export default function Page() {
  return <PolicyPage policy="cookies" />;
}
