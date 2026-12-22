import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyPublicVoteCounts, publicVoteId, publicVoteNoticeApplies } from "./case-vote-ui";

describe("公开案例投票对账", () => {
  it("旧的多段卡片用 voteId 记账，次数和提示落到同一分享记录的各张卡片", () => {
    const first = {
      id: "legacy-multi-id:0",
      voteId: "legacy-multi-id",
      accurate: 0,
      inaccurate: 0,
    };
    const second = {
      id: "legacy-multi-id:1",
      voteId: "legacy-multi-id",
      accurate: 0,
      inaccurate: 0,
    };
    const fresh = {
      id: "new-record-id",
      voteId: "new-record-id",
      accurate: 0,
      inaccurate: 0,
    };

    assert.equal(publicVoteId(first), "legacy-multi-id");
    assert.equal(publicVoteId({ id: "legacy-multi-id:1" }), "legacy-multi-id");
    assert.equal(publicVoteId(fresh), "new-record-id");

    const updated = applyPublicVoteCounts([fresh, first, second], publicVoteId(first), 1, 0);
    assert.equal(updated[0]?.accurate, 0);
    assert.equal(updated[1]?.accurate, 1);
    assert.equal(updated[2]?.accurate, 1);
    assert.equal(first.id === publicVoteId(first), false);

    assert.equal(publicVoteNoticeApplies(first, "legacy-multi-id"), true);
    assert.equal(publicVoteNoticeApplies(second, "legacy-multi-id"), true);
    assert.equal(publicVoteNoticeApplies(fresh, "legacy-multi-id"), false);
  });
});
