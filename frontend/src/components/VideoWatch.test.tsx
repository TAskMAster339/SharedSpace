import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { VideoWatch } from './VideoWatch';
jest.mock('./SEOHead', () => () => null);
jest.mock('./ui/FilePreview', () => ({ FilePreview: () => null }));
test('plays the next clip unless automatic advance is disabled', () => {
  const select = jest.fn();
  render(
    <VideoWatch
      id="a"
      title="Первый"
      owner="alex"
      src="/a"
      clips={[
        { id: 'a', filename: 'Первый' },
        { id: 'b', filename: 'Второй' },
      ]}
      onSelect={select}
      onBack={jest.fn()}
    />,
  );
  const video = screen.getByLabelText('Видеозапись');
  fireEvent.ended(video);
  expect(select).toHaveBeenCalledWith('b');
  fireEvent.click(screen.getByLabelText('Автопереход'));
  fireEvent.ended(video);
  expect(select).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Второй'));
  expect(select).toHaveBeenCalledTimes(2);
  expect(screen.queryByText('Скачать')).toBeNull();
});
