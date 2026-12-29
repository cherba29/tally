package com.cherba29.tally.data.builder

import com.cherba29.tally.NotFoundException
import com.cherba29.tally.core.Account
import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.MonthName.FEB
import com.cherba29.tally.core.MonthName.JAN
import com.cherba29.tally.core.MonthName.MAR
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.ints.shouldBeLessThanOrEqual
import io.kotest.matchers.shouldBe
import kotlinx.datetime.LocalDate

class AccountFlowBuilderTest : DescribeSpec({
  describe("AccountFlowBuilder") {
    it("builds a 3-column flow with synthetic Retained and Drawdown nodes") {
      val testBudget = budget {
        val payroll = Account(
          name = "payroll",
          path = listOf("external", "work"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val groceries = Account(
          name = "groceries",
          path = listOf("external", "food"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val checking = Account(
          name = "checking",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val savings = Account(
          name = "savings",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )

        addAccount(payroll, mapOf(JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))
        addAccount(groceries, mapOf(JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))
        addAccount(checking, mapOf(JAN / 2026 to Balance(100_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))
        addAccount(savings, mapOf(JAN / 2026 to Balance(500_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))

        // Payroll -> checking: $5,000; checking -> groceries: $2,000 => Retained $3,000
        addAccountTransfer(
          fromAccount = payroll,
          toAccountName = "checking",
          month = JAN / 2026,
          balance = Balance(500_000, LocalDate(2026, 1, 5), Balance.Type.CONFIRMED)
        )
        addAccountTransfer(
          fromAccount = checking,
          toAccountName = "groceries",
          month = JAN / 2026,
          balance = Balance(200_000, LocalDate(2026, 1, 10), Balance.Type.CONFIRMED)
        )
        // Savings -> groceries: $1,000 with no inflow => Drawdown $1,000
        addAccountTransfer(
          fromAccount = savings,
          toAccountName = "groceries",
          month = JAN / 2026,
          balance = Balance(100_000, LocalDate(2026, 1, 15), Balance.Type.CONFIRMED)
        )
      }

      val graph = testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026)

      graph.nodes.filter { it.stage == FlowStage.SOURCE }.map { it.label } shouldBe listOf("payroll", "Drawdown")
      graph.nodes.filter { it.stage == FlowStage.ACCOUNT }.map { it.label } shouldBe listOf("checking", "savings")
      graph.nodes.filter { it.stage == FlowStage.TARGET }.map { it.label } shouldBe listOf("groceries", "Retained")

      val retainedLink = graph.links.single { it.target == AccountFlowBuilder.RETAINED_NODE_ID }
      retainedLink.source shouldBe "mid:alex/internal/checking"
      retainedLink.amount shouldBe 300_000L

      val drawdownLink = graph.links.single { it.source == AccountFlowBuilder.DRAWDOWN_NODE_ID }
      drawdownLink.target shouldBe "mid:alex/internal/savings"
      drawdownLink.amount shouldBe 100_000L

      // Verify exact flow conservation on every middle node.
      for (midNode in graph.nodes.filter { it.stage == FlowStage.ACCOUNT }) {
        val incoming = graph.links.filter { it.target == midNode.id }.sumOf { it.amount }
        val outgoing = graph.links.filter { it.source == midNode.id }.sumOf { it.amount }
        incoming shouldBe outgoing
      }
    }

    it("keeps strict 3-column DAG when counterparties appear on both source and target sides") {
      val testBudget = budget {
        val amazon = Account(
          name = "amazon",
          path = listOf("external", "shopping"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val checking = Account(
          name = "checking",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val creditCard = Account(
          name = "credit-card",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )

        addAccount(amazon, mapOf(JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))
        addAccount(checking, mapOf(JAN / 2026 to Balance(100_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))
        addAccount(creditCard, mapOf(JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))

        // Credit card spends $300 at amazon and receives $50 refund from amazon.
        addAccountTransfer(
          fromAccount = creditCard,
          toAccountName = "amazon",
          month = JAN / 2026,
          balance = Balance(30_000, LocalDate(2026, 1, 10), Balance.Type.CONFIRMED)
        )
        addAccountTransfer(
          fromAccount = amazon,
          toAccountName = "credit-card",
          month = JAN / 2026,
          balance = Balance(5_000, LocalDate(2026, 1, 12), Balance.Type.CONFIRMED)
        )
        // Checking pays off $250 to credit-card.
        addAccountTransfer(
          fromAccount = checking,
          toAccountName = "credit-card",
          month = JAN / 2026,
          balance = Balance(25_000, LocalDate(2026, 1, 20), Balance.Type.CONFIRMED)
        )
      }

      val graph = testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026)

      // Amazon appears in both SOURCE (refund) and TARGET (spend) with distinct stage-prefixed IDs.
      graph.nodes.map { it.id } shouldContain "src:alex/external/shopping/amazon"
      graph.nodes.map { it.id } shouldContain "dst:alex/external/shopping/amazon"
      // Checking -> credit-card appears as outflow from checking and inflow to credit-card,
      // leaving credit-card perfectly balanced ($50 + $250 = $300, zero Retained/Drawdown).
      graph.nodes.none { it.id == AccountFlowBuilder.RETAINED_NODE_ID } shouldBe true
      graph.links.single { it.source == AccountFlowBuilder.DRAWDOWN_NODE_ID }.let { link ->
        link.target shouldBe "mid:alex/internal/checking"
        link.amount shouldBe 25_000L
      }

      // Every link strictly goes SOURCE -> ACCOUNT or ACCOUNT -> TARGET (zero cycles).
      val stages = graph.nodes.associate { it.id to it.stage }
      for (link in graph.links) {
        val srcStage = stages.getValue(link.source)
        val dstStage = stages.getValue(link.target)
        val validTransition = (srcStage == FlowStage.SOURCE && dstStage == FlowStage.ACCOUNT) ||
          (srcStage == FlowStage.ACCOUNT && dstStage == FlowStage.TARGET)
        validTransition shouldBe true
      }
    }

    it("skips self-transfers inside a branch middle node and respects closed months") {
      val testBudget = budget {
        val payroll = Account(
          name = "payroll",
          path = listOf("external"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val checking = Account(
          name = "checking",
          path = listOf("internal", "bank"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        val savings = Account(
          name = "savings",
          path = listOf("internal", "bank"),
          owners = setOf("alex"),
          openedOn = JAN / 2026,
          closedOn = JAN / 2026
        )

        addAccount(
          payroll,
          mapOf(
            JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED),
            FEB / 2026 to Balance(0, LocalDate(2026, 2, 1), Balance.Type.CONFIRMED)
          )
        )
        addAccount(
          checking,
          mapOf(
            JAN / 2026 to Balance(100_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED),
            FEB / 2026 to Balance(200_000, LocalDate(2026, 2, 1), Balance.Type.CONFIRMED)
          )
        )
        addAccount(
          savings,
          mapOf(
            JAN / 2026 to Balance(50_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)
          )
        )

        // Internal transfer within bank (checking -> savings) in Jan should be skipped when viewing alex/internal.
        addAccountTransfer(
          fromAccount = checking,
          toAccountName = "savings",
          month = JAN / 2026,
          balance = Balance(40_000, LocalDate(2026, 1, 10), Balance.Type.CONFIRMED)
        )
        // External income to checking across Jan & Feb.
        addAccountTransfer(
          fromAccount = payroll,
          toAccountName = "checking",
          month = JAN / 2026,
          balance = Balance(100_000, LocalDate(2026, 1, 15), Balance.Type.CONFIRMED)
        )
        addAccountTransfer(
          fromAccount = payroll,
          toAccountName = "checking",
          month = FEB / 2026,
          balance = Balance(120_000, LocalDate(2026, 2, 15), Balance.Type.CONFIRMED)
        )
      }

      // Viewing alex/internal with startMonth = null (Max) aggregates Jan + Feb under middle node "bank".
      val graph = testBudget.accountFlows("alex/internal", startMonth = null, endMonth = FEB / 2026)
      graph.nodes.filter { it.stage == FlowStage.ACCOUNT }.map { it.accountPath } shouldBe listOf("alex/internal/bank")
      val payrollLink = graph.links.single { it.source == "src:alex/external/payroll" }
      payrollLink.amount shouldBe 220_000L
      payrollLink.transactionCount shouldBe 2
      // Checking -> savings transfer was excluded as intra-bank self-transfer.
      graph.nodes.none { it.label == "savings" || it.label == "checking" } shouldBe true
    }

    it("groups overflow counterparties by parent path and falls back to Other when still above limit") {
      val testBudget = budget {
        val checking = Account(
          name = "checking",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        addAccount(checking, mapOf(JAN / 2026 to Balance(1_000_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))

        val expenses = listOf(
          Triple("electric", listOf("external", "household"), 10_000L),
          Triple("water", listOf("external", "household"), 5_000L),
          Triple("groceries", listOf("external", "food"), 80_000L),
          Triple("dining", listOf("external", "food"), 30_000L),
          Triple("rent", listOf("external", "housing"), 250_000L)
        )
        for ((name, path, amt) in expenses) {
          addAccount(
            Account(name = name, path = path, owners = setOf("alex"), openedOn = JAN / 2026),
            mapOf(JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED))
          )
          addAccountTransfer(
            fromAccount = checking,
            toAccountName = name,
            month = JAN / 2026,
            balance = Balance(amt, LocalDate(2026, 1, 10), Balance.Type.CONFIRMED)
          )
        }
      }

      // With maxSideNodes = 5, all 5 external accounts fit by individual name.
      val fullGraph = testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026, maxSideNodes = 5)
      val fullTargets = fullGraph.nodes.filter { it.stage == FlowStage.TARGET && !it.isSynthetic }
      fullTargets shouldHaveSize 5
      fullTargets.all { !it.isGrouped } shouldBe true

      // With maxSideNodes = 3, both 2-member groups (household = $150, food = $1100) collapse to parent paths,
      // while rent ($2500) remains individual -> 3 nodes total!
      val groupedGraph = testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026, maxSideNodes = 3)
      val groupedTargets = groupedGraph.nodes.filter { it.stage == FlowStage.TARGET && !it.isSynthetic }
      groupedTargets.map { it.label } shouldBe listOf("rent", "food", "household")
      groupedTargets.single { it.label == "food" }.let { node ->
        node.isGrouped shouldBe true
        node.accountPath shouldBe "alex/external/food"
      }
      val foodLink = groupedGraph.links.single { it.target == "dst:alex/external/food" }
      foodLink.amount shouldBe 110_000L
      foodLink.transactionCount shouldBe 2

      // With maxSideNodes = 2, the two depth-3 groups (food + household) climb up to their shared
      // parent path ("external") while rent remains individual -> 2 nodes total!
      val climbedGraph = testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026, maxSideNodes = 2)
      val climbedTargets = climbedGraph.nodes.filter { it.stage == FlowStage.TARGET && !it.isSynthetic }
      climbedTargets.size shouldBeLessThanOrEqual 2
      climbedTargets.map { it.label } shouldBe listOf("rent", "external")
      climbedGraph.links.single { it.target == "dst:alex/external" }.amount shouldBe 125_000L
    }

    it("falls back to Other bucket when distinct top-level categories still exceed maxSideNodes") {
      val testBudget = budget {
        val checking = Account(
          name = "checking",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        addAccount(checking, mapOf(JAN / 2026 to Balance(1_000_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))

        val distinctCategories = listOf(
          Triple("acctA", listOf("catA"), 500_000L),
          Triple("acctB", listOf("catB"), 200_000L),
          Triple("acctC", listOf("catC"), 100_000L)
        )
        for ((name, path, amt) in distinctCategories) {
          addAccount(
            Account(name = name, path = path, owners = setOf("alex"), openedOn = JAN / 2026),
            mapOf(JAN / 2026 to Balance(0, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED))
          )
          addAccountTransfer(
            fromAccount = checking,
            toAccountName = name,
            month = JAN / 2026,
            balance = Balance(amt, LocalDate(2026, 1, 10), Balance.Type.CONFIRMED)
          )
        }
      }

      val cappedGraph = testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026, maxSideNodes = 2)
      val cappedTargets = cappedGraph.nodes.filter { it.stage == FlowStage.TARGET && !it.isSynthetic }
      cappedTargets.map { it.label } shouldBe listOf("acctA", "Other (2)")
      cappedGraph.links.single { it.target == "dst:__other__" }.amount shouldBe 300_000L
    }

    it("handles leaf summary nodes, empty ranges, unknown paths, and invalid maxSideNodes") {
      val testBudget = budget {
        val checking = Account(
          name = "checking",
          path = listOf("internal"),
          owners = setOf("alex"),
          openedOn = JAN / 2026
        )
        addAccount(checking, mapOf(JAN / 2026 to Balance(100_000, LocalDate(2026, 1, 1), Balance.Type.CONFIRMED)))
      }

      // No transfers -> empty graph
      val noFlow = testBudget.accountFlows("alex/internal/checking", JAN / 2026, JAN / 2026)
      noFlow.nodes.shouldBeEmpty()
      noFlow.links.shouldBeEmpty()

      // Disjoint month range -> empty graph
      val disjoint = testBudget.accountFlows("alex/internal", MAR / 2026, MAR / 2026)
      disjoint.nodes.shouldBeEmpty()

      // Unknown path -> NotFoundException
      shouldThrow<NotFoundException> {
        testBudget.accountFlows("alex/missing", JAN / 2026, JAN / 2026)
      }

      // Invalid maxSideNodes -> IllegalArgumentException
      shouldThrow<IllegalArgumentException> {
        testBudget.accountFlows("alex/internal", JAN / 2026, JAN / 2026, maxSideNodes = 1)
      }
    }

    it("formats group labels concisely") {
      AccountFlowBuilder.formatGroupLabel(listOf("alex", "external", "household")) shouldBe "household"
      AccountFlowBuilder.formatGroupLabel(listOf("alex", "external", "closed", "util")) shouldBe "closed/util"
      AccountFlowBuilder.formatGroupLabel(listOf("alex", "external")) shouldBe "external"
      AccountFlowBuilder.formatGroupLabel(listOf("alex", "internal", "bank")) shouldBe "internal/bank"
      AccountFlowBuilder.formatGroupLabel(listOf("alex")) shouldBe "alex"
    }
  }
})
