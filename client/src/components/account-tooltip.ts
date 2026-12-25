import {LitElement, css, html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {type GqlAccount} from '../gql_types';
import {renderTooltipHeader} from './tooltip-helpers';
import {tooltipSharedStyles} from './tooltip-styles';

@customElement('account-tooltip')
export class AccountTooltip extends LitElement {
  static override styles = [
    tooltipSharedStyles,
    css`
      td:first-child {
        font-weight: 700;
        background-color: #f0f3f6;
        color: #24292f;
        white-space: nowrap;
      }
      a {
        color: #0969da;
      }
    `,
  ];

  @property({attribute: false})
  account: GqlAccount | undefined = undefined;

  onCloseButton() {
    this.dispatchEvent(new CustomEvent('close'));
  }
  override render() {
    if (!this.account) {
      return nothing;
    }
    return html`
      ${renderTooltipHeader(this.account.name, 'Close account details', () => this.onCloseButton())}
      <table>
        <tr>
          <td>Account</td>
          <td>
            ${
              this.account.url
                ? html`<a href="${this.account.url}" target="_blank">${this.account.name}</a>`
                : this.account.name
            }
          </td>
        </tr>
        <tr>
          <td>Description</td>
          <td>${this.account.description}</td>
        </tr>
        <tr>
          <td>Number</td>
          <td>${this.account.number}</td>
        </tr>
        <tr>
          <td>User Name</td>
          <td>${this.account.userName}</td>
        </tr>
        <tr>
          <td>Password</td>
          <td>${this.account.password}</td>
        </tr>
        <tr>
          <td>Opened On</td>
          <td>${this.account.openedOn}</td>
        </tr>
        <tr>
          <td>Phone</td>
          <td>${this.account.phone}</td>
        </tr>
        <tr>
          <td>Address</td>
          <td>${this.account.address}</td>
        </tr>
        <tr>
          <td>Statement Closes</td>
          <td>${this.account.statementCloseDay}</td>
        </tr>
      </table>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'account-tooltip': AccountTooltip;
  }
}
