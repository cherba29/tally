package com.cherba29.tally.data

import com.cherba29.tally.core.Account
import com.cherba29.tally.core.MonthName.AUG
import com.cherba29.tally.core.MonthName.DEC
import com.cherba29.tally.core.MonthName.JUL
import com.cherba29.tally.core.MonthName.NOV
import com.cherba29.tally.core.MonthName.OCT
import com.cherba29.tally.core.MonthName.SEP
import com.cherba29.tally.recurring.RecurringTransactionIndex
import com.cherba29.tally.utils.TreeNode
import com.cherba29.tally.utils.root
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch

class BudgetTest : DescribeSpec({
  describe("isClosed") {
    it("empty budget all accounts are closed") {
      val tree = root(Profile()) { }
      val budget = Budget(
        months = AUG / 2026..SEP / 2026,
        tree = tree,
        nodeToStatement = mapOf()
      )
      budget.isClosed(tree, AUG / 2026) shouldBe true
    }

    it("single open account") {
      val tree = root(Profile()) {
        leaf(
          "test-account",
          Profile(
            account = Account(
              name = "test-account",
              path = listOf(),
              owners = setOf("john"),
              openedOn = AUG / 2026
            )
          )
        )
      }
      val node = tree["test-account"] as TreeNode.Leaf
      val budget = Budget(
        months = AUG / 2026..SEP / 2026,
        tree = tree,
        nodeToStatement = mapOf()
      )
      budget.isClosed(tree, AUG / 2026) shouldBe false
      budget.isClosed(node, AUG / 2026) shouldBe false
      budget.isClosed(node, SEP / 2026) shouldBe false
      budget.isClosed(node, DEC / 2026) shouldBe false
      budget.isClosed(node, JUL / 2026) shouldBe true
    }

    it("nested open - closed accounts") {
      val tree = root(Profile()) {
        branch("internal", Profile()) {
          leaf(
            "test-account1",
            Profile(
              Account(
                name = "test-account1",
                path = listOf("internal"),
                owners = setOf("john"),
                openedOn = AUG / 2026
              )
            )
          )
        }
        branch("external", Profile(isExternal = true)) {
          leaf(
            "test-account2",
            Profile(
              Account(
                name = "test-account2",
                path = listOf("external"),
                owners = setOf("john"),
                openedOn = AUG / 2026,
                closedOn = AUG / 2026
              ),
              isExternal = true
            )
          )
        }
        leaf(
          "test-account3",
          Profile(
            Account(
              name = "test-account3",
              path = listOf(),
              owners = setOf("john"),
              openedOn = AUG / 2026,
              closedOn = SEP / 2026
            )
          )
        )
      }
      val node1 = tree[listOf("internal", "test-account1")] as TreeNode.Leaf
      val internalNode = tree[listOf("internal")] as TreeNode.Branch
      val node2 = tree[listOf("external", "test-account2")] as TreeNode.Leaf
      val externalNode = tree[listOf("external")] as TreeNode.Branch
      val node3 = tree[listOf("test-account3")] as TreeNode.Leaf
      val budget = Budget(
        months = AUG / 2026..SEP / 2026,
        tree = tree,
        nodeToStatement = mapOf()
      )
      (JUL / 2026..DEC / 2026).associateWith { budget.isClosed(node1, it) } shouldBe mapOf(
        JUL / 2026 to true,
        AUG / 2026 to false,
        SEP / 2026 to false,
        OCT / 2026 to false,
        NOV / 2026 to false,
        DEC / 2026 to false
      )
      (JUL / 2026..DEC / 2026).associateWith { budget.isClosed(node2, it) } shouldBe mapOf(
        JUL / 2026 to true,
        AUG / 2026 to false,
        SEP / 2026 to true,
        OCT / 2026 to true,
        NOV / 2026 to true,
        DEC / 2026 to true
      )
      (JUL / 2026..DEC / 2026).associateWith { budget.isClosed(node3, it) } shouldBe mapOf(
        JUL / 2026 to true,
        AUG / 2026 to false,
        SEP / 2026 to false,
        OCT / 2026 to true,
        NOV / 2026 to true,
        DEC / 2026 to true
      )
      (JUL / 2026..DEC / 2026).associateWith { budget.isClosed(internalNode, it) } shouldBe mapOf(
        JUL / 2026 to true,
        AUG / 2026 to false,
        SEP / 2026 to false,
        OCT / 2026 to false,
        NOV / 2026 to false,
        DEC / 2026 to false
      )
      (JUL / 2026..DEC / 2026).associateWith { budget.isClosed(externalNode, it) } shouldBe mapOf(
        JUL / 2026 to true,
        AUG / 2026 to false,
        SEP / 2026 to true,
        OCT / 2026 to true,
        NOV / 2026 to true,
        DEC / 2026 to true
      )
      (JUL / 2026..DEC / 2026).associateWith { budget.isClosed(tree, it) } shouldBe mapOf(
        JUL / 2026 to true,
        AUG / 2026 to false,
        SEP / 2026 to false,
        OCT / 2026 to false,
        NOV / 2026 to false,
        DEC / 2026 to false
      )
    }

    it("is thread-safe under concurrent lookups and distinguishes same-named accounts across owners") {
      val aliceAccount = Account(
        name = "checking",
        owners = setOf("alice"),
        path = listOf("internal"),
        openedOn = AUG / 2026,
        closedOn = SEP / 2026
      )
      val bobAccount = Account(
        name = "checking",
        owners = setOf("bob"),
        path = listOf("internal"),
        openedOn = AUG / 2026
      )
      val tree = root(Profile()) {
        branch("alice", Profile()) {
          branch("internal", Profile()) {
            leaf("checking", Profile(account = aliceAccount))
          }
        }
        branch("bob", Profile()) {
          branch("internal", Profile()) {
            leaf("checking", Profile(account = bobAccount))
          }
        }
      }
      val aliceNode = tree[listOf("alice", "internal", "checking")]!!
      val bobNode = tree[listOf("bob", "internal", "checking")]!!
      val budget = Budget(
        months = JUL / 2026..DEC / 2026,
        tree = tree,
        nodeToStatement = mapOf()
      )
      coroutineScope {
        val jobs = (1..32).map {
          async(Dispatchers.Default) {
            for (month in JUL / 2026..DEC / 2026) {
              budget.isClosed(aliceNode, month) shouldBe (month < AUG / 2026 || month > SEP / 2026)
              budget.isClosed(bobNode, month) shouldBe (month < AUG / 2026)
              budget.isClosed(tree, month) shouldBe (month < AUG / 2026)
            }
          }
        }
        jobs.awaitAll()
      }
    }
  }

  describe("recurringIndex and getAccountNode") {
    it("supports secondary constructor and awaits incomplete deferred recurring index") {
      val tree = root(Profile()) {
        leaf(
          "checking",
          Profile(
            account = Account(
              name = "checking",
              path = listOf(),
              owners = setOf("john"),
              openedOn = AUG / 2026
            )
          )
        )
      }
      val immediateBudget = Budget(
        months = AUG / 2026..SEP / 2026,
        tree = tree,
        nodeToStatement = emptyMap(),
        recurringIndex = RecurringTransactionIndex.EMPTY
      )
      immediateBudget.recurringIndex shouldBe RecurringTransactionIndex.EMPTY
      immediateBudget.getAccountNode("checking")?.name shouldBe "checking"
      immediateBudget.getAccountNode("missing") shouldBe null

      val deferred = CompletableDeferred<RecurringTransactionIndex>()
      val asyncBudget = Budget(
        months = AUG / 2026..SEP / 2026,
        tree = tree,
        nodeToStatement = emptyMap(),
        recurringIndexDeferred = deferred
      )
      coroutineScope {
        launch(Dispatchers.Default) {
          deferred.complete(RecurringTransactionIndex.EMPTY)
        }
        asyncBudget.recurringIndex shouldBe RecurringTransactionIndex.EMPTY
      }
    }
  }
})
