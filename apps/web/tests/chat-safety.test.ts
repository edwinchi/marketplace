import { describe, expect, it } from "vitest";
import { safetyTipFor } from "@/lib/chat-safety";

describe("safetyTipFor", () => {
  it("spots requests to pay before seeing the item", () => {
    expect(safetyTipFor("Please send a deposit and I will reserve it")).toBe("deposit");
    expect(safetyTipFor("Pay first, then I ship")).toBe("deposit");
    expect(safetyTipFor("Abeg pay am first before I bring am")).toBe("deposit");
    expect(safetyTipFor("Il faut un acompte de 20 000 FCFA")).toBe("deposit");
    expect(safetyTipFor("Eerst betalen dan stuur ik hem op")).toBe("deposit");
  });
  it("spots transfers, gift cards and crypto", () => {
    expect(safetyTipFor("Send it by Western Union")).toBe("transfer");
    expect(safetyTipFor("I accept iTunes gift cards")).toBe("transfer");
    expect(safetyTipFor("Pay in USDT only")).toBe("transfer");
  });
  it("spots requests for verification codes", () => {
    expect(safetyTipFor("Send me the code I just sent to your phone")).toBe("code");
    expect(safetyTipFor("What is the OTP?")).toBe("code");
    expect(safetyTipFor("Envoie-moi le code de vérification")).toBe("code");
    expect(safetyTipFor("请把验证码发给我")).toBe("code");
  });
  it("spots payment and verify links", () => {
    expect(safetyTipFor("Confirm here: https://secure-pay-marketit.example/verify")).toBe("link");
  });
  it("stays quiet on normal messages", () => {
    expect(safetyTipFor("Is it still available?")).toBeNull();
    expect(safetyTipFor("Can I see it tomorrow in Ikeja?")).toBeNull();
    expect(safetyTipFor("Here's the ad: https://marketitnow.net/listings/bike-123")).toBeNull();
    expect(safetyTipFor("The battery code on the back says BX-200")).toBeNull();
  });
});
