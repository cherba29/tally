import {type ReactiveController, type ReactiveControllerHost} from 'lit';
import {type BackendClient, type ConnectionState} from '../api';

export interface LiveUpdatesControllerOptions {
  getClient: () => BackendClient;
  onReload: () => void;
}

/**
 * Lit ReactiveController managing the WebSocket live-reload subscription
 * lifecycle and exposing the current connection state.
 */
export class LiveUpdatesController implements ReactiveController {
  private readonly host: ReactiveControllerHost;
  private readonly options: LiveUpdatesControllerOptions;
  private unsubscribe?: () => void;
  connectionState: ConnectionState = 'disconnected';

  constructor(host: ReactiveControllerHost, options: LiveUpdatesControllerOptions) {
    this.host = host;
    this.options = options;
    host.addController(this);
  }

  hostConnected(): void {
    this.unsubscribe = this.options.getClient().subscribeToUpdates(
      () => this.options.onReload(),
      (state) => {
        this.connectionState = state;
        this.host.requestUpdate();
      }
    );
  }

  hostDisconnected(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }
}
