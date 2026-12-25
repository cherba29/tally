package com.cherba29.tally.utils

import kotlin.math.absoluteValue
import kotlin.math.pow
import kotlin.math.sign

class IrregularCashFlow {
  private val contributions = ArrayList<Long>()
  private val gains = ArrayList<Long>()
  private var periodCount: Int = 0
  private var prodOnContributions: Double = 1.0
  private var prodOnGains: Double = 1.0
  private var prodTotal: Double = 1.0
  var totalContributions: Long = 0
    private set
  val contributionFraction: Double get() = if (total == 0L) 0.0 else totalContributions.toDouble() / total
  var totalGains: Long = 0
    private set
  val gainsFraction: Double get() = if (total == 0L) 0.0 else totalGains.toDouble() / total
  var total: Long = 0
    private set

  fun add(
    contribution: Long,
    gain: Long
  ) {
    contributions.add(contribution)
    gains.add(gain)
    periodCount++
    totalContributions += contribution
    totalGains += gain
    val totalWithNewContribution = total + contribution
    prodOnContributions *= 1.0 + if (totalWithNewContribution == 0L) 0.0 else gain.toDouble() / totalWithNewContribution
    val totalWithNewGain = total + gain
    prodOnGains *= 1.0 + if (totalWithNewGain == 0L) 0.0 else contribution.toDouble() / totalWithNewGain
    prodTotal *= 1.0 + if (total == 0L) 0.0 else (gain + contribution).toDouble() / total
    total += gain + contribution
  }

  fun effectiveRateOfReturnOnContributions(): Double = effectiveRateFromProduct(prodOnContributions, periodCount)

  fun effectiveRateOfReturnOnGains(): Double = effectiveRateFromProduct(prodOnGains, periodCount)

  fun effectiveRateOfReturn(): Double = effectiveRateFromProduct(prodTotal, periodCount)

  /**
   * Average age of the amount = Sum age_i * amt_i / tot.
   */
  fun weightedAverageAmountAge(): Double {
    if (total == 0L) return 0.0
    var sum = 0.0
    var runningAmount = 0L
    val n = contributions.size
    for (idx in n - 1 downTo 0) {
      runningAmount += contributions[idx] + gains[idx]
      if (runningAmount > 0) {
        val age = n - idx
        sum += age * runningAmount
        runningAmount = 0L
      }
    }
    return sum / total
  }

  fun weightedContributionsAge(): Double {
    if (totalContributions <= 0L) return 0.0
    var sum = 0.0
    var runningAmount = 0L
    val n = contributions.size
    for (idx in n - 1 downTo 0) {
      runningAmount += contributions[idx]
      if (runningAmount > 0) {
        val age = n - idx
        sum += age * runningAmount
        runningAmount = 0L
      }
    }
    return sum / totalContributions
  }

  fun weightedGainsAge(): Double {
    if (totalGains <= 0L) return 0.0
    var sum = 0.0
    var runningAmount = 0L
    val n = gains.size
    for (idx in n - 1 downTo 0) {
      runningAmount += gains[idx]
      if (runningAmount > 0) {
        val age = n - idx
        sum += age * runningAmount
        runningAmount = 0L
      }
    }
    return sum / totalGains
  }

  companion object {
    private fun effectiveRateFromProduct(
      product: Double,
      count: Int
    ): Double =
      if (count < 2) {
        0.0
      } else {
        product.sign * (product.absoluteValue.pow(12.0 / (count - 1)) - 1)
      }

    fun effectiveRateOfReturn(rates: List<Double>): Double =
      if (rates.size < 2) {
        0.0
      } else {
        var product = 1.0
        for (rate in rates) {
          product *= rate
        }
        effectiveRateFromProduct(product, rates.size)
      }
  }
}
