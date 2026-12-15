import { PolicyPage, policyMetadata } from "@/components/policy-page";

export const generateMetadata = () => policyMetadata("candidates");

export default function Page() {
  return <PolicyPage policy="candidates" />;
}
