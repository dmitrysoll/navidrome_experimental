import React from 'react'
import { act, render, screen } from '@testing-library/react'
import { Provider } from 'react-redux'
import { combineReducers, legacy_createStore as createStore } from 'redux'
import { expect, it, vi } from 'vitest'
import { setServerIndicator } from '../actions/player'
import { playerReducer } from '../reducers/playerReducer'
import { SongTitleField } from './SongTitleField'

vi.mock('react-admin', () => ({
  FunctionField: ({ render, record }) => render(record),
}))

it('follows the selected device through playing, pause, track change and an empty server queue', () => {
  const store = createStore(combineReducers({ player: playerReducer }), {
    player: { current: { trackId: 'local', paused: true } },
  })
  render(
    <Provider store={store}>
      <div data-testid="local">
        <SongTitleField record={{ id: 'local', title: 'Local' }} />
      </div>
      <div data-testid="remote">
        <SongTitleField
          record={{ id: 'row', mediaFileId: 'remote', title: 'Remote' }}
        />
      </div>
    </Provider>,
  )
  const update = (indicator) =>
    act(() => {
      store.dispatch(setServerIndicator(indicator))
    })
  update({ trackId: 'remote', paused: false })
  expect(screen.getByTestId('remote')).toContainElement(
    screen.getByAltText('playing'),
  )
  update({ trackId: 'remote', paused: true })
  expect(screen.getByTestId('remote')).toContainElement(
    screen.getByAltText('paused'),
  )
  update({ trackId: 'local', paused: false })
  expect(screen.getByTestId('local')).toContainElement(
    screen.getByAltText('playing'),
  )
  update({ trackId: undefined, paused: true })
  expect(screen.queryByRole('img')).toBeNull()
  update(null)
  expect(screen.getByTestId('local')).toContainElement(
    screen.getByAltText('paused'),
  )
})
