package com.cherba29.tally.server

import com.cherba29.tally.NotFoundException
import com.cherba29.tally.data.BudgetLoadingException
import graphql.ErrorType
import graphql.GraphQLContext
import graphql.execution.DataFetcherExceptionHandlerParameters
import graphql.execution.ResultPath
import graphql.language.SourceLocation
import graphql.schema.DataFetchingEnvironment
import io.kotest.core.spec.style.DescribeSpec
import io.kotest.matchers.shouldBe
import io.mockk.every
import io.mockk.mockk
import java.util.concurrent.CompletionException

class LoggingDataFetcherExceptionHandlerTest : DescribeSpec({
  val handler = LoggingDataFetcherExceptionHandler()

  fun handle(exception: Throwable) =
    handler
      .handleException(
        DataFetcherExceptionHandlerParameters
          .newExceptionParameters()
          .exception(exception)
          .dataFetchingEnvironment(
            mockk<DataFetchingEnvironment>(relaxed = true) {
              every { executionStepInfo.path } returns ResultPath.parse("/table")
              every { field.sourceLocation } returns SourceLocation(3, 11)
              every { fieldDefinition } returns null
              every { arguments } returns emptyMap()
              every { graphQlContext } returns GraphQLContext.getDefault()
            }
          ).build()
      ).join()
      .errors
      .single()

  describe("structured GraphQL error codes") {
    it("maps BudgetLoadingException to BUDGET_LOADING_ERROR with location metadata") {
      val err = handle(
        BudgetLoadingException(
          message = "bad yaml",
          fileName = "checking.yaml",
          lineNumber = 42,
          fieldPath = "balances[0]"
        )
      )
      err.errorType shouldBe ErrorType.DataFetchingException
      err.extensions["code"] shouldBe "BUDGET_LOADING_ERROR"
      err.extensions["file"] shouldBe "checking.yaml"
      err.extensions["line"] shouldBe 42
      err.extensions["fieldPath"] shouldBe "balances[0]"
    }

    it("maps NotFoundException to NOT_FOUND and unwraps CompletionException") {
      val err = handle(CompletionException(NotFoundException("Account missing")))
      err.errorType shouldBe ErrorType.DataFetchingException
      err.message shouldBe "Account missing"
      err.extensions["code"] shouldBe "NOT_FOUND"
    }

    it("maps IllegalArgumentException to BAD_USER_INPUT with ValidationError type") {
      val err = handle(IllegalArgumentException("Invalid month range"))
      err.errorType shouldBe ErrorType.ValidationError
      err.message shouldBe "Invalid month range"
      err.extensions["code"] shouldBe "BAD_USER_INPUT"
    }
  }
})
