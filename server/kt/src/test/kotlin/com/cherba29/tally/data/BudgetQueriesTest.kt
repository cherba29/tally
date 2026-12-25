package com.cherba29.tally.data

import com.cherba29.tally.NotFoundException
import com.cherba29.tally.core.Account
import com.cherba29.tally.core.Balance
import com.cherba29.tally.core.MonthName.FEB
import com.cherba29.tally.core.MonthName.JAN
import com.cherba29.tally.core.MonthName.MAR
import com.cherba29.tally.data.builder.budget
import com.cherba29.tally.recurring.RecurringCadence
import com.cherba29.tally.recurring.RecurringGroup
import com.cherba29.tally.recurring.RecurringTransactionIndex
import com.cherba29.tally.utils.root
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import kotlinx.datetime.LocalDate

class BudgetQueriesTest : DescribeSpec({
  val sampleBudget = budget {
    val checking = Account(
      name = "checking",
      path = listOf("bank"),
      owners = setOf("bob", "alice"),
      openedOn = JAN / 2025
    )
    addAccount(
      checking,
      mapOf(
        JAN / 2025 to Balance(100_00, LocalDate(2025, 1, 1), Balance.Type.CONFIRMED),
        FEB / 2025 to Balance(120_00, LocalDate(2025, 2, 1), Balance.Type.CONFIRMED)
      )
    )
  }

  describe("statement query") {
    it("throws NotFoundException when path is a branch rather than a leaf account") {
      val err = shouldThrow<NotFoundException> {
        sampleBudget.statement("alice/bank", JAN / 2025)
      }
      err.message shouldContain "is not an account path"
    }

    it("throws NotFoundException when account path or month does not exist") {
      shouldThrow<NotFoundException> {
        sampleBudget.statement("alice/bank/missing", JAN / 2025)
      }
      shouldThrow<NotFoundException> {
        sampleBudget.statement("alice/bank/checking", MAR / 2025)
      }
    }
  }

  describe("summary query") {
    it("throws NotFoundException for unknown summary path or empty month intersection") {
      shouldThrow<NotFoundException> {
        sampleBudget.summary("alice/unknown", JAN / 2025, FEB / 2025)
      }
      shouldThrow<NotFoundException> {
        sampleBudget.summary("alice/bank", MAR / 2025, MAR / 2025)
      }
    }
  }

  describe("table query") {
    it("defaults to first alphabetically sorted owner when owner is null or empty") {
      val resNull = sampleBudget.table(null, JAN / 2025, FEB / 2025)
      resNull.currentOwner shouldBe "alice"
      resNull.owners shouldBe listOf("alice", "bob")

      val resBlank = sampleBudget.table("", JAN / 2025, FEB / 2025)
      resBlank.currentOwner shouldBe "alice"
    }

    it("throws IllegalArgumentException for unknown owner, disjoint months, or empty budget") {
      shouldThrow<IllegalArgumentException> {
        sampleBudget.table("charlie", JAN / 2025, FEB / 2025)
      }
      shouldThrow<IllegalArgumentException> {
        sampleBudget.table("alice", MAR / 2025, MAR / 2025)
      }
      val emptyBudget = Budget(
        months = JAN / 2025..FEB / 2025,
        tree = root(Profile()) {},
        nodeToStatement = emptyMap()
      )
      shouldThrow<IllegalArgumentException> {
        emptyBudget.table(null, JAN / 2025, FEB / 2025)
      }
    }
  }

  describe("recurringGroup synchronous lookup") {
    val group = RecurringGroup(
      id = "grp-1",
      label = "Internet",
      cadence = RecurringCadence.MONTHLY,
      typicalDayOfMonth = 15,
      averageAmount = 7500L,
      minAmount = 7500L,
      maxAmount = 7500L,
      totalAmount = 15000L,
      isFixedAmount = true,
      occurrences = emptyList()
    )
    val budgetWithRecurring = Budget(
      months = sampleBudget.months,
      tree = sampleBudget.tree,
      nodeToStatement = sampleBudget.nodeToStatement,
      recurringIndex = RecurringTransactionIndex.fromGroups(listOf(group))
    )

    it("returns matching group and throws NotFoundException for unknown id") {
      budgetWithRecurring.recurringGroup("grp-1") shouldBe group
      shouldThrow<NotFoundException> {
        budgetWithRecurring.recurringGroup("missing-id")
      }
    }
  }
})
